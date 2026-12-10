"""Department spreadsheet import: parse, validate, preview, commit.

Department data is personal: USN and email go to ``person_contact`` only.
Parsing is pure (no DB). ``preview_import`` and ``commit_import`` share one
planning pass; preview never writes, commit writes everything in one
transaction and skips rows that have errors.
"""

import csv
import io
import re
from dataclasses import asdict, dataclass, field
from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.entities import normalize_key, resolve_entity
from app.models import (
    Account,
    Branch,
    Channel,
    CompanySegment,
    Entity,
    EntityAlias,
    EntityKind,
    ErasedUsn,
    Event,
    EventKind,
    EventSkill,
    ImportBatch,
    OUTCOME_KINDS,
    Person,
    PersonContact,
    PersonOrigin,
    StudentUsn,
    Verification,
    Visibility,
)
from app.pilot.usn import is_valid_usn, normalize_usn, usn_hmac

PEOPLE_COLUMNS = [
    "usn", "name", "email", "batch_year", "outcome", "company", "role",
    "program", "channel", "segment", "outcome_semester",
]
EVENT_COLUMNS = ["usn", "kind", "name", "company", "domain", "skills", "semester"]

MAX_FILE_BYTES = 2 * 1024 * 1024
MAX_ROWS = 5000
MAX_TEXT = 200
HARD_ROW_CAP = 20000  # every row, blank or not, per sheet

PEOPLE_REQUIRED = ["usn", "name", "batch_year"]
EVENTS_REQUIRED = ["usn", "kind", "name"]

OUTCOMES = ("job", "higher_studies", "other")
EVENT_KINDS = {
    "internship": EventKind.internship,
    "project": EventKind.project,
    "course": EventKind.course,
    "certification": EventKind.certification,
    "honor": EventKind.honor,
}
_EVENT_ENTITY = {
    EventKind.course: EntityKind.course,
    EventKind.certification: EntityKind.certification,
    EventKind.honor: EntityKind.honor_type,
    EventKind.project: EntityKind.project_domain,
    EventKind.internship: EntityKind.company,
}

MSG_REQUIRED = "Required."
MSG_USN = "Not a valid VTU USN (e.g. 4JN22CD001)."
MSG_BATCH = "Batch year must be a year like 2022."
MSG_OUTCOME = "Use job, higher_studies or other."
MSG_JOB = "Company and role are needed for a job."
MSG_PROGRAM = "Program is needed for higher studies."
MSG_CHANNEL = "Use on_campus, off_campus, ppo or referral."
MSG_SEGMENT = "Use service, product, gcc, startup, core, govt_psu or academia."
MSG_EMAIL = "Not a valid email."
MSG_NO_PERSON = "No person with this USN in the file or already imported."
MSG_KIND = "Use internship, project, course, certification or honor."
MSG_SEMESTER = "Semester must be 1–8."
MSG_LONG = f"Too long (max {MAX_TEXT} characters)."
MSG_NAME = "Use letters or numbers in this name."

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


@dataclass
class RowError:
    sheet: str
    row: int
    column: str | None
    message: str


@dataclass
class ParsedFile:
    people: list[dict] = field(default_factory=list)
    events: list[dict] = field(default_factory=list)
    errors: list[RowError] = field(default_factory=list)
    # USN -> first row number of an events row that failed validation
    bad_event_usns: dict[str, int] = field(default_factory=dict)
    # True when the upload carried at least one events row (even an invalid one)
    events_provided: bool = False


@dataclass
class ImportPreview:
    new: int = 0
    updated: int = 0
    unchanged: int = 0
    skipped_claimed: int = 0
    skipped_erased: int = 0
    skipped_errors: int = 0
    errors: list[RowError] = field(default_factory=list)
    new_vocabulary: dict[str, list[str]] = field(default_factory=dict)

    def as_dict(self) -> dict:
        return asdict(self)


# --------------------------------------------------------------------------- parsing


class _TooManyRows(Exception):
    pass


def _cell(v) -> str:
    if v is None:
        return ""
    if isinstance(v, bool):
        return str(v)
    if isinstance(v, float) and v.is_integer():
        return str(int(v))
    return str(v).strip()


def _int(raw: str) -> int | None:
    try:
        f = float(raw)
    except ValueError:
        return None
    return int(f) if f.is_integer() else None


def _read_csv(data: bytes) -> list[list[str]]:
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("cp1252", errors="replace")
    return [[_cell(c) for c in row] for row in csv.reader(io.StringIO(text))]


def _read_xlsx(data: bytes) -> dict[str, list[list[str]]]:
    from openpyxl import load_workbook

    wb = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    out: dict[str, list[list[str]]] = {}
    try:
        for ws in wb.worksheets:
            ws.reset_dimensions()
            rows: list[list[str]] = []
            nonblank = 0
            for values in ws.iter_rows(values_only=True):
                if len(rows) >= HARD_ROW_CAP:
                    raise _TooManyRows
                row = [_cell(v) for v in values]
                if any(row):
                    nonblank += 1
                rows.append(row)
                if nonblank > MAX_ROWS + 1:
                    break
            out[ws.title.strip().lower()] = rows
    finally:
        wb.close()
    return out


def _sheet_rows(
    sheet: str,
    rows: list[list[str]],
    columns: list[str],
    required: list[str],
    errors: list[RowError],
) -> list[dict]:
    if not rows:
        return []
    header = [h.strip().lower() for h in rows[0]]
    for col in required:
        if col not in header:
            errors.append(RowError(sheet, 1, col, f"Missing column '{col}'."))
    if any(col not in header for col in required):
        return []
    idx = {c: header.index(c) for c in columns if c in header}
    out: list[dict] = []
    for n, row in enumerate(rows[1:], start=2):
        if not any(row):
            continue
        if len(out) >= MAX_ROWS:
            errors.append(RowError(sheet, n, None, f"Too many rows (max {MAX_ROWS} per sheet)."))
            return []
        d = {c: (row[i] if i < len(row) else "") for c, i in idx.items()}
        for c in columns:
            d.setdefault(c, "")
        d["_row"] = n
        out.append(d)
    return out


def _validate_people(raw: list[dict], errors: list[RowError]) -> list[dict]:
    seen: dict[str, int] = {}
    out: list[dict] = []
    year_max = date.today().year + 4
    for d in raw:
        n = d["_row"]
        errs: list[RowError] = []

        def err(col: str | None, msg: str) -> None:
            errs.append(RowError("people", n, col, msg))

        usn = normalize_usn(d["usn"])
        if not usn:
            err("usn", MSG_REQUIRED)
        elif not is_valid_usn(usn):
            err("usn", MSG_USN)
        elif usn in seen:
            err("usn", f"Duplicate USN in this file (first seen on row {seen[usn]}).")
        else:
            seen[usn] = n
        _check_text_into(d, errs, n)
        if not d["name"]:
            err("name", MSG_REQUIRED)
        year = None
        if not d["batch_year"]:
            err("batch_year", MSG_REQUIRED)
        else:
            year = _int(d["batch_year"])
            if year is None or not 2000 <= year <= year_max:
                err("batch_year", MSG_BATCH)
        email = d["email"].lower()
        if email and not _EMAIL_RE.match(email):
            err("email", MSG_EMAIL)
        outcome = d["outcome"].lower().replace(" ", "_")
        if outcome in ("higher_study", "higher_studies"):
            outcome = "higher_studies"
        if outcome and outcome not in OUTCOMES:
            err("outcome", MSG_OUTCOME)
        elif outcome == "job" and not (d["company"] and d["role"]):
            err(None, MSG_JOB)
        elif outcome == "higher_studies" and not d["program"]:
            err("program", MSG_PROGRAM)
        channel = d["channel"].lower()
        if channel and channel not in {c.value for c in Channel}:
            err("channel", MSG_CHANNEL)
        segment = d["segment"].lower()
        if segment and segment not in {s.value for s in CompanySegment}:
            err("segment", MSG_SEGMENT)
        sem = None
        if d["outcome_semester"]:
            sem = _int(d["outcome_semester"])
            if sem is None or not 1 <= sem <= 8:
                err("outcome_semester", MSG_SEMESTER)
        for col, kind in (("company", EntityKind.company), ("role", EntityKind.role),
                          ("program", EntityKind.program)):
            if d[col] and not _keyable(d[col]):
                err(col, MSG_NAME)
        if errs:
            errors.extend(errs)
            continue
        out.append({
            "usn": usn, "name": d["name"], "email": email or None, "batch_year": year,
            "outcome": outcome, "company": d["company"], "role": d["role"],
            "program": d["program"], "channel": channel or None, "segment": segment or None,
            "outcome_semester": sem, "row": n,
        })
    return out


def _check_text_into(d: dict, errs: list[RowError], n: int) -> None:
    sheet = "people" if "outcome" in d else "events"
    for c, v in d.items():
        if c != "_row" and len(v) > MAX_TEXT:
            errs.append(RowError(sheet, n, c, MSG_LONG))


def _keyable(name: str) -> bool:
    try:
        normalize_key(name)
    except ValueError:
        return False
    return True


def _validate_events(
    raw: list[dict], errors: list[RowError], bad_usns: dict[str, int]
) -> list[dict]:
    out: list[dict] = []
    for d in raw:
        n = d["_row"]
        errs: list[RowError] = []

        def err(col: str | None, msg: str) -> None:
            errs.append(RowError("events", n, col, msg))

        usn = normalize_usn(d["usn"])
        if not usn:
            err("usn", MSG_REQUIRED)
        elif not is_valid_usn(usn):
            err("usn", MSG_USN)
        _check_text_into(d, errs, n)
        kind = d["kind"].lower()
        if not kind:
            err("kind", MSG_REQUIRED)
        elif kind not in EVENT_KINDS:
            err("kind", MSG_KIND)
        name = d["name"]
        company = d["company"]
        domain = d["domain"]
        if kind == "internship":
            company = company or name
            if not company:
                err("company", MSG_REQUIRED)
            name = name or company
        elif not name:
            err("name", MSG_REQUIRED)
        if kind == "project":
            domain = domain or name
        sem = None
        if d["semester"]:
            sem = _int(d["semester"])
            if sem is None or not 1 <= sem <= 8:
                err("semester", MSG_SEMESTER)
        entity_name = {"internship": company, "project": domain}.get(kind, name)
        if kind in EVENT_KINDS and entity_name and not _keyable(entity_name):
            err("name", MSG_NAME)
        skills = [s.strip() for s in d["skills"].split(";") if s.strip()]
        for s in skills:
            if len(s) > MAX_TEXT:
                err("skills", MSG_LONG)
                break
            if not _keyable(s):
                err("skills", MSG_NAME)
                break
        if errs:
            errors.extend(errs)
            if usn and is_valid_usn(usn):
                bad_usns.setdefault(usn, n)
            continue
        out.append({
            "usn": usn, "kind": EVENT_KINDS[kind], "title": name,
            "entity_name": entity_name, "skills": skills, "semester": sem, "row": n,
        })
    return out


def parse_upload(files: list[tuple[str, bytes]]) -> ParsedFile:
    parsed = ParsedFile()
    errors = parsed.errors
    if not files:
        errors.append(RowError("file", 0, None, "Choose a file to import."))
        return parsed
    sheets: dict[str, list[list[str]]] = {}
    for fname, data in files:
        low = fname.lower()
        if len(data) > MAX_FILE_BYTES:
            errors.append(RowError(fname, 0, None, "File is larger than 2 MB."))
            continue
        try:
            if low.endswith(".xlsx"):
                if len(files) > 1:
                    errors.append(RowError(fname, 0, None, "Upload one .xlsx on its own."))
                    continue
                sheets.update(_read_xlsx(data))
            elif low.endswith(".csv"):
                if "people" in low:
                    sheets["people"] = _read_csv(data)
                elif "events" in low:
                    sheets["events"] = _read_csv(data)
                else:
                    errors.append(
                        RowError(fname, 0, None, "Name CSV files people.csv and events.csv.")
                    )
            else:
                errors.append(RowError(fname, 0, None, "Use an .xlsx or .csv file."))
        except _TooManyRows:
            errors.append(
                RowError(fname, 0, None, f"Too many rows (max {MAX_ROWS} per sheet).")
            )
        except Exception:  # corrupt/hostile upload: report, never 500
            errors.append(RowError(fname, 0, None, "Could not read this file."))
    if "people" not in sheets and "events" not in sheets:
        if not errors:
            errors.append(RowError("file", 0, None, "No people or events sheet found."))
        return parsed
    raw_people = _sheet_rows(
        "people", sheets.get("people", []), PEOPLE_COLUMNS, PEOPLE_REQUIRED, errors
    )
    raw_events = _sheet_rows(
        "events", sheets.get("events", []), EVENT_COLUMNS, EVENTS_REQUIRED, errors
    )
    parsed.events_provided = bool(raw_events)
    parsed.people = _validate_people(raw_people, errors)
    parsed.events = _validate_events(raw_events, errors, parsed.bad_event_usns)
    return parsed


# --------------------------------------------------------------------------- planning


class _Resolver:
    """Alias-aware entity lookup that never creates; caches results."""

    def __init__(self, session: Session) -> None:
        self.session = session
        self.cache: dict[tuple[EntityKind, str], int | None] = {}
        self.new_names: dict[EntityKind, dict[str, str]] = {}

    def find(self, kind: EntityKind, name: str) -> int | None:
        key = normalize_key(name)
        ck = (kind, key)
        if ck not in self.cache:
            alias = self.session.scalar(
                select(EntityAlias).where(EntityAlias.kind == kind, EntityAlias.alias_key == key)
            )
            eid = alias.entity_id if alias else None
            if eid is None:
                eid = self.session.scalar(
                    select(Entity.id).where(Entity.kind == kind, Entity.key == key)
                )
            self.cache[ck] = eid
        return self.cache[ck]

    def ref(self, kind: EntityKind, name: str):
        """Comparable token: entity id if it exists, else a marker (and note as new)."""
        eid = self.find(kind, name)
        if eid is not None:
            return eid
        key = normalize_key(name)
        self.new_names.setdefault(kind, {}).setdefault(key, name.strip())
        return ("new", key)


def _event_specs(person: dict | None, events: list[dict]) -> list[dict]:
    """Incoming events as neutral specs: kind, entity (kind,name)|None, org, title, ..."""
    specs: list[dict] = []
    if person is not None and person["outcome"]:
        sem, ch = person["outcome_semester"] or 8, None  # spec 6.4: blank means semester 8
        if person["outcome"] == "job":
            specs.append({
                "kind": EventKind.job, "entity": (EntityKind.role, person["role"]),
                "org": person["company"], "title": None, "semester": sem,
                "channel": person["channel"], "skills": [], "segment": person["segment"],
            })
        elif person["outcome"] == "higher_studies":
            specs.append({
                "kind": EventKind.higher_study, "entity": (EntityKind.program, person["program"]),
                "org": None, "title": None, "semester": sem, "channel": ch,
                "skills": [], "segment": None,
            })
        else:
            specs.append({
                "kind": EventKind.other_outcome, "entity": None, "org": None, "title": None,
                "semester": sem, "channel": ch, "skills": [], "segment": None,
            })
    for e in events:
        kind = e["kind"]
        title = None
        org = None
        if kind == EventKind.internship:
            org = e["entity_name"]
            title = e["title"]
        specs.append({
            "kind": kind, "entity": (_EVENT_ENTITY[kind], e["entity_name"]),
            "org": org, "title": title, "semester": e["semester"], "channel": None,
            "skills": e["skills"], "segment": None,
        })
    return specs


def _spec_token(r: _Resolver, spec: dict):
    ent = r.ref(*spec["entity"]) if spec["entity"] else None
    org = r.ref(EntityKind.company, spec["org"]) if spec["org"] else None
    skills = tuple(sorted(
        {r.ref(EntityKind.skill, s) for s in spec["skills"]}, key=repr
    ))
    return (
        spec["kind"].value, repr(ent), repr(org), spec["semester"] or 0,
        spec["channel"] or "", spec["title"] or "", repr(skills),
    )


def _in_scope(kind: EventKind, scope: str) -> bool:
    if scope == "outcome":
        return kind in OUTCOME_KINDS
    if scope == "non_outcome":
        return kind not in OUTCOME_KINDS
    return True


def _scope(person_row: dict | None, events_provided: bool) -> str:
    """Which stored events an upload replaces: events-only uploads replace non-outcome
    events; people-only uploads replace outcome events; both replace everything."""
    if person_row is None:
        return "non_outcome"
    return "all" if events_provided else "outcome"


def _stored_tokens(session: Session, person_id: int, scope: str) -> list:
    out = []
    for ev in session.scalars(select(Event).where(Event.person_id == person_id)):
        if not _in_scope(ev.kind, scope):
            continue
        sk = tuple(sorted(
            session.scalars(select(EventSkill.entity_id).where(EventSkill.event_id == ev.id)),
            key=repr,
        ))
        out.append((
            ev.kind.value, repr(ev.entity_id), repr(ev.org_entity_id), ev.semester or 0,
            ev.channel.value if ev.channel else "", ev.title or "", repr(sk),
        ))
    return sorted(out)


@dataclass
class _Item:
    usn: str
    action: str  # new | update | unchanged
    person: dict | None
    events: list[dict]
    existing: Person | None = None
    contact: PersonContact | None = None
    scope: str = "all"


@dataclass
class _Plan:
    result: ImportPreview
    items: list[_Item]


def _plan(session: Session, branch: Branch, parsed: ParsedFile) -> _Plan:
    result = ImportPreview(errors=list(parsed.errors))
    people = {p["usn"]: p for p in parsed.people}
    events_by_usn: dict[str, list[dict]] = {}
    resolver = _Resolver(session)

    contacts: dict[str, PersonContact] = {}
    wanted = set(people) | {e["usn"] for e in parsed.events} | set(parsed.bad_event_usns)
    if wanted:
        for c in session.scalars(
            select(PersonContact).where(
                PersonContact.branch_id == branch.id, PersonContact.usn.in_(wanted)
            )
        ):
            contacts[c.usn] = c

    erased_only: set[str] = set()
    for e in parsed.events:
        if e["usn"] not in people and e["usn"] not in contacts:
            if _is_erased(session, e["usn"]):
                erased_only.add(e["usn"])
            else:
                result.errors.append(RowError("events", e["row"], "usn", MSG_NO_PERSON))
            continue
        events_by_usn.setdefault(e["usn"], []).append(e)

    items: list[_Item] = []
    usns = set(people) | set(events_by_usn) | erased_only
    usns |= {u for u in parsed.bad_event_usns if u in contacts}
    for usn in sorted(usns):
        if _is_erased(session, usn):
            result.skipped_erased += 1
            continue
        contact = contacts.get(usn)
        person_row = people.get(usn)
        existing = session.get(Person, contact.person_id) if contact else None
        if existing is not None and (existing.claimed or existing.origin != PersonOrigin.import_):
            result.skipped_claimed += 1
            continue
        if existing is not None and usn in parsed.bad_event_usns:
            # Never replace stored events with a partial set.
            result.skipped_errors += 1
            row = person_row["row"] if person_row else parsed.bad_event_usns[usn]
            result.errors.append(
                RowError(
                    "people" if person_row else "events", row, None,
                    "Not updated: fix the errors in this person's rows first.",
                )
            )
            continue
        evs = events_by_usn.get(usn, [])
        specs = _event_specs(person_row, evs)
        scope = _scope(person_row, parsed.events_provided)
        specs = [s for s in specs if _in_scope(s["kind"], scope)]
        tokens = sorted(_spec_token(resolver, s) for s in specs)
        if existing is None:
            action = "new"
        else:
            same = _stored_tokens(session, existing.id, scope) == tokens
            if person_row is not None:
                same = (
                    same
                    and existing.display_name == person_row["name"]
                    and existing.batch_year == person_row["batch_year"]
                    and contact.email == person_row["email"]
                )
            action = "unchanged" if same else "update"
        if action == "new":
            result.new += 1
        elif action == "update":
            result.updated += 1
        else:
            result.unchanged += 1
        items.append(_Item(usn, action, person_row, specs, existing, contact, scope))
    result.new_vocabulary = {
        k.value: sorted(v.values(), key=str.casefold) for k, v in resolver.new_names.items()
    }
    return _Plan(result, items)


def _is_erased(session: Session, usn: str) -> bool:
    return session.scalar(
        select(ErasedUsn.id).where(ErasedUsn.usn_hmac == usn_hmac(usn))
    ) is not None


class BranchMissing(LookupError):
    """The branch row does not exist (database not set up for it)."""

    def __init__(self, code: str) -> None:
        super().__init__(f"unknown branch {code}")
        self.code = code


def _branch(session: Session, code: str) -> Branch:
    branch = session.scalar(select(Branch).where(Branch.code == code))
    if branch is None:
        raise BranchMissing(code)
    return branch


def preview_import(session: Session, branch_code: str, parsed: ParsedFile) -> ImportPreview:
    return _plan(session, _branch(session, branch_code), parsed).result


# --------------------------------------------------------------------------- commit


def _write_events(session: Session, person: Person, specs: list[dict]) -> None:
    for spec in specs:
        entity_id = org_id = None
        if spec["entity"]:
            entity_id = resolve_entity(session, *spec["entity"]).id
        if spec["org"]:
            company = resolve_entity(session, EntityKind.company, spec["org"])
            org_id = company.id
            if spec["segment"] and company.segment is None:
                company.segment = CompanySegment(spec["segment"])
            if spec["kind"] == EventKind.internship:
                entity_id = company.id
        ev = Event(
            person_id=person.id, kind=spec["kind"], entity_id=entity_id, org_entity_id=org_id,
            title=spec["title"], semester=spec["semester"],
            channel=Channel(spec["channel"]) if spec["channel"] else None,
            verification=Verification.staff_verified,
        )
        session.add(ev)
        session.flush()
        sids = dict.fromkeys(
            resolve_entity(session, EntityKind.skill, s).id for s in spec["skills"]
        )
        for sid in sids:
            session.add(EventSkill(event_id=ev.id, entity_id=sid))
    session.flush()


def _delete_events(session: Session, person_id: int, scope: str) -> None:
    q = select(Event.id).where(Event.person_id == person_id)
    if scope == "non_outcome":
        q = q.where(Event.kind.notin_(list(OUTCOME_KINDS)))
    elif scope == "outcome":
        q = q.where(Event.kind.in_(list(OUTCOME_KINDS)))
    ids = list(session.scalars(q))
    if ids:
        session.execute(delete(EventSkill).where(EventSkill.event_id.in_(ids)))
        session.execute(delete(Event).where(Event.id.in_(ids)))
        session.flush()


def commit_import(
    session: Session, staff: Account, branch_code: str, parsed: ParsedFile, filename: str
) -> ImportPreview:
    branch = _branch(session, branch_code)
    try:
        plan = _plan(session, branch, parsed)
        for item in plan.items:
            if item.action == "unchanged":
                continue
            row = item.person
            if item.action == "new":
                person = Person(
                    branch_id=branch.id, display_name=row["name"], batch_year=row["batch_year"],
                    visibility=Visibility.aggregate_only, claimed=False,
                    origin=PersonOrigin.import_,
                )
                session.add(person)
                session.flush()
                # Department data wins: a USN someone else only typed is released.
                session.execute(
                    delete(StudentUsn).where(
                        StudentUsn.branch_id == branch.id, StudentUsn.usn == item.usn
                    )
                )
                session.add(
                    PersonContact(
                        person_id=person.id, branch_id=branch.id, usn=item.usn, email=row["email"]
                    )
                )
            else:
                person = item.existing
                if row is not None:
                    person.display_name = row["name"]
                    person.batch_year = row["batch_year"]
                    item.contact.email = row["email"]
                _delete_events(session, person.id, item.scope)
            _write_events(session, person, item.events)
        counts = {
            "new": plan.result.new, "updated": plan.result.updated,
            "unchanged": plan.result.unchanged, "skipped_claimed": plan.result.skipped_claimed,
            "skipped_erased": plan.result.skipped_erased,
            "skipped_errors": plan.result.skipped_errors, "errors": len(plan.result.errors),
        }
        session.add(
            ImportBatch(
                branch_id=branch.id, account_id=staff.id, filename=filename[:255], counts=counts
            )
        )
        session.commit()
    except Exception:
        session.rollback()
        raise
    return plan.result
