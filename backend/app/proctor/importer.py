"""Proctor sheet import: one spreadsheet linking faculty proctors to mentee USNs.

Parsing reuses the Phase 4 helpers (cell cleanup, CSV/xlsx readers, row caps).
Preview and commit share one planning pass; preview never writes, commit replaces
the branch's proctor rows in one transaction and refuses (writes nothing) while any
row has errors.
"""

from dataclasses import asdict, dataclass, field
from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.auth.tokens import normalize_email
from app.models import Account, ErasedUsn, ImportBatch, Proctor, ProctorBlock, ProctorMentee
from app.pilot.importer import (
    _EMAIL_RE,
    MAX_FILE_BYTES,
    MAX_ROWS,
    MSG_EMAIL,
    MSG_REQUIRED,
    MSG_USN,
    BranchMissing,
    RowError,
    _branch,
    _int,
    _read_csv,
    _read_xlsx,
    _sheet_rows,
    _TooManyRows,
)
from app.pilot.usn import is_valid_usn, normalize_usn, usn_hmac

__all__ = ["BranchMissing", "MAX_FILE_BYTES", "PROCTOR_COLUMNS"]

PROCTOR_COLUMNS = ["proctor_email", "proctor_name", "mentee_usn", "mentee_name", "mentee_batch_year"]
REQUIRED = ["proctor_email", "proctor_name", "mentee_usn", "mentee_name"]
MAX_TEXT = 200
SHEET = "proctors"

MSG_BATCH = "Batch year must be a year like 2027."
MSG_LONG = f"Too long (max {MAX_TEXT} characters)."


@dataclass
class ProctorImportPreview:
    proctors: int = 0
    mentees: int = 0
    matched_students: int = 0
    skipped_erased: int = 0
    errors: list[RowError] = field(default_factory=list)
    committed: bool = False

    def as_dict(self) -> dict:
        return asdict(self)


@dataclass
class _Plan:
    result: ProctorImportPreview
    rows: list[dict]


def _parse(files: list[tuple[str, bytes]], errors: list[RowError]) -> list[dict]:
    if not files:
        errors.append(RowError("file", 0, None, "Choose a file to import."))
        return []
    rows: list[list[str]] | None = None
    for fname, data in files:
        low = fname.lower()
        if len(data) > MAX_FILE_BYTES:
            errors.append(RowError(fname, 0, None, "File is larger than 2 MB."))
            continue
        if rows is not None:
            errors.append(RowError(fname, 0, None, "Upload one proctor sheet at a time."))
            continue
        try:
            if low.endswith(".xlsx"):
                sheets = _read_xlsx(data)
                rows = sheets.get(SHEET) or (next(iter(sheets.values())) if sheets else [])
            elif low.endswith(".csv"):
                rows = _read_csv(data)
            else:
                errors.append(RowError(fname, 0, None, "Use an .xlsx or .csv file."))
        except _TooManyRows:
            errors.append(RowError(fname, 0, None, f"Too many rows (max {MAX_ROWS})."))
        except Exception:  # corrupt/hostile upload: report, never 500
            errors.append(RowError(fname, 0, None, "Could not read this file."))
    if rows is None:
        return []
    return _sheet_rows(SHEET, rows, PROCTOR_COLUMNS, REQUIRED, errors)


def _validate(raw: list[dict], errors: list[RowError]) -> list[dict]:
    year_max = date.today().year + 4
    seen: dict[str, int] = {}
    out: list[dict] = []
    for d in raw:
        n = d["_row"]
        errs: list[RowError] = []

        def err(col: str, msg: str) -> None:
            errs.append(RowError(SHEET, n, col, msg))

        email = normalize_email(d["proctor_email"])
        if not email:
            err("proctor_email", MSG_REQUIRED)
        elif not _EMAIL_RE.match(email):
            err("proctor_email", MSG_EMAIL)
        if not d["proctor_name"]:
            err("proctor_name", MSG_REQUIRED)
        usn = normalize_usn(d["mentee_usn"])
        if not usn:
            err("mentee_usn", MSG_REQUIRED)
        elif not is_valid_usn(usn):
            err("mentee_usn", MSG_USN)
        elif usn in seen:
            err("mentee_usn", f"This student is listed twice (first on row {seen[usn]}).")
        if not d["mentee_name"]:
            err("mentee_name", MSG_REQUIRED)
        year = None
        if d["mentee_batch_year"]:
            year = _int(d["mentee_batch_year"])
            if year is None or not 2000 <= year <= year_max:
                err("mentee_batch_year", MSG_BATCH)
        for c in ("proctor_email", "proctor_name", "mentee_name"):
            if len(d[c]) > MAX_TEXT:
                err(c, MSG_LONG)
        if errs:
            errors.extend(errs)
            continue
        seen[usn] = n
        out.append({
            "email": email, "pname": d["proctor_name"], "usn": usn,
            "mname": d["mentee_name"], "year": year, "row": n,
        })
    return out


def _erased(session: Session, usns: list[str]) -> set[str]:
    if not usns:
        return set()
    by_hmac = {usn_hmac(u): u for u in usns}
    hits = session.scalars(select(ErasedUsn.usn_hmac).where(ErasedUsn.usn_hmac.in_(list(by_hmac))))
    return {by_hmac[h] for h in hits}


def _plan(session: Session, branch, files: list[tuple[str, bytes]]) -> _Plan:
    from app.path.sharing import is_sharing
    from app.proctor.matching import matched_person

    errors: list[RowError] = []
    rows = _validate(_parse(files, errors), errors)
    erased = _erased(session, [r["usn"] for r in rows])
    kept = [r for r in rows if r["usn"] not in erased]
    existing = {
        p.email.lower(): p.id
        for p in session.scalars(select(Proctor).where(Proctor.branch_id == branch.id))
    }
    matched = 0
    for r in kept:
        # Transient (never added to the session): lets matching honour existing blocks.
        probe = ProctorMentee(
            proctor_id=existing.get(r["email"]), branch_id=branch.id, usn=r["usn"],
            mentee_name=r["mname"],
        )
        person = matched_person(session, probe)
        if person is not None and is_sharing(session, person.id):
            matched += 1
    result = ProctorImportPreview(
        proctors=len({r["email"] for r in kept}), mentees=len(kept), matched_students=matched,
        skipped_erased=len(erased), errors=errors,
    )
    return _Plan(result, kept)


def preview_proctor_import(
    session: Session, branch_code: str, files: list[tuple[str, bytes]]
) -> ProctorImportPreview:
    return _plan(session, _branch(session, branch_code), files).result


def commit_proctor_import(
    session: Session,
    staff: Account,
    branch_code: str,
    files: list[tuple[str, bytes]],
    filename: str = "proctors",
) -> ProctorImportPreview:
    branch = _branch(session, branch_code)
    try:
        plan = _plan(session, branch, files)
        if plan.result.errors or not plan.rows:
            # Ruling P5: any error row (or nothing usable) means nothing is written.
            session.rollback()
            return plan.result
        proctors = {
            p.email.lower(): p
            for p in session.scalars(select(Proctor).where(Proctor.branch_id == branch.id))
        }
        email_of = {p.id: e for e, p in proctors.items()}
        discussed = {
            (email_of.get(m.proctor_id), m.usn): m.last_discussed_at
            for m in session.scalars(
                select(ProctorMentee).where(ProctorMentee.branch_id == branch.id)
            )
            if m.last_discussed_at is not None
        }
        session.execute(delete(ProctorMentee).where(ProctorMentee.branch_id == branch.id))
        wanted = {r["email"] for r in plan.rows}
        gone = [p.id for e, p in proctors.items() if e not in wanted]
        if gone:
            session.execute(delete(ProctorBlock).where(ProctorBlock.proctor_id.in_(gone)))
            session.execute(delete(Proctor).where(Proctor.id.in_(gone)))
        for r in plan.rows:
            p = proctors.get(r["email"])
            if p is not None:
                p.name = r["pname"]
            if p is None:
                p = Proctor(branch_id=branch.id, email=r["email"], name=r["pname"])
                session.add(p)
                session.flush()
                proctors[r["email"]] = p
            session.add(ProctorMentee(
                proctor_id=p.id, branch_id=branch.id, usn=r["usn"], mentee_name=r["mname"],
                mentee_batch_year=r["year"],
                last_discussed_at=discussed.get((r["email"], r["usn"])),
            ))
        session.flush()
        counts = {
            "proctors": plan.result.proctors, "mentees": plan.result.mentees,
            "skipped_erased": plan.result.skipped_erased, "errors": len(plan.result.errors),
        }
        session.add(ImportBatch(
            branch_id=branch.id, account_id=staff.id, filename=filename[:255], counts=counts,
        ))
        session.commit()
        plan.result.committed = True
    except Exception:
        session.rollback()
        raise
    return plan.result

