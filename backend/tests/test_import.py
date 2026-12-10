import csv
import io
import json

import pytest
from openpyxl import Workbook

from app.config import settings
from app.models import (
    Branch,
    Event,
    EventKind,
    EventSkill,
    ErasedUsn,
    Entity,
    EntityKind,
    ImportBatch,
    Person,
    PersonContact,
    PersonOrigin,
    StudentUsn,
    Verification,
    Visibility,
)
from app.pilot.importer import EVENT_COLUMNS, PEOPLE_COLUMNS, parse_upload
from app.pilot.usn import usn_hmac
from sqlalchemy.orm import Session

from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import make_branch

P_HEAD = PEOPLE_COLUMNS
E_HEAD = EVENT_COLUMNS


def prow(**kw):
    return [str(kw.get(c, "")) for c in P_HEAD]


def erow(**kw):
    return [str(kw.get(c, "")) for c in E_HEAD]


def csv_bytes(head, rows) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(head)
    w.writerows(rows)
    return buf.getvalue().encode()


def xlsx_bytes(people, events) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "people"
    ws.append(P_HEAD)
    for r in people:
        ws.append(r)
    ws2 = wb.create_sheet("events")
    ws2.append(E_HEAD)
    for r in events:
        ws2.append(r)
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


def files(people, events=None):
    out = [("files", ("people.csv", csv_bytes(P_HEAD, people), "text/csv"))]
    if events is not None:
        out.append(("files", ("events.csv", csv_bytes(E_HEAD, events), "text/csv")))
    return out


GOOD = [
    prow(usn="4JN22CD001", name="Asha Rao", email="asha@example.com", batch_year="2023",
         outcome="job", company="Infosys", role="Software Engineer", channel="on_campus",
         segment="service", outcome_semester="8"),
    prow(usn="4JN19CD002", name="Ravi K", email="ravi@example.com", batch_year="2023",
         outcome="higher_studies", program="MS Computer Science"),
    prow(usn="4JN19CD003", name="Mita S", batch_year="2023", outcome="other"),
]
GOOD_EVENTS = [
    erow(usn="4JN22CD001", kind="internship", name="Backend intern", company="Zoho",
         skills="Python; SQL", semester="6"),
    erow(usn="4JN19CD002", kind="project", name="Chat app", domain="Web", skills="React"),
    erow(usn="4JN19CD002", kind="certification", name="AWS CCP", semester="7"),
]


@pytest.fixture
def staff_client(make_member_client, monkeypatch, session):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    make_branch(session, "CSE")
    session.commit()
    return make_member_client("boss@example.com")


def preview(c, f):
    r = c.post("/api/staff/import/preview", files=f)
    assert r.status_code == 200, r.text
    return r.json()


def commit(c, f):
    r = c.post("/api/staff/import/commit", files=f)
    assert r.status_code == 200, r.text
    return r.json()


def test_preview_counts_and_writes_nothing(staff_client, session):
    out = preview(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["new"] == 3 and out["errors"] == []
    assert session.query(Person).count() == 0
    assert session.query(PersonContact).count() == 0
    assert session.query(Event).count() == 0
    assert session.query(Entity).count() == 0
    assert "Infosys" in out["new_vocabulary"]["company"]
    assert "Software Engineer" in out["new_vocabulary"]["role"]


def test_messy_rows_get_row_errors(staff_client, session):
    people = [
        prow(usn=" 4jn22cd001 ", name=" Asha ", batch_year="2022.0"),
        prow(usn="4JN19CD1", name="Bad", batch_year="2022"),
        prow(usn="4JN19CD002", name="Ok", batch_year="2022"),
        prow(usn="4JN22CD001", name="Dup", batch_year="2022"),
        [""] * len(P_HEAD),
    ]
    events = [
        erow(usn="4JN22CD001", kind="project", name="X", domain="Web"),
        erow(usn="4JN19CD002", kind="bogus", name="X"),
        erow(usn="4JN19CD999", kind="project", name="X", domain="Web"),
        erow(usn="4JN22CD001", kind="course", name="DBMS", semester="9"),
    ]
    out = preview(staff_client, files(people, events))
    errs = {(e["sheet"], e["row"], e["message"]) for e in out["errors"]}
    assert ("people", 3, "Not a valid VTU USN (e.g. 4JN22CD001).") in errs
    assert ("people", 5, "Duplicate USN in this file (first seen on row 2).") in errs
    assert ("events", 3, "Use internship, project, course, certification or honor.") in errs
    assert ("events", 4, "No person with this USN in the file or already imported.") in errs
    assert ("events", 5, "Semester must be 1–8.") in errs
    assert out["new"] == 2
    assert session.query(Person).count() == 0


def test_field_validation_messages(staff_client):
    people = [
        prow(usn="4JN22CD001", name="", batch_year="1990"),
        prow(usn="4JN19CD002", name="A", batch_year="2022", outcome="wat"),
        prow(usn="4JN19CD003", name="A", batch_year="2022", outcome="job"),
        prow(usn="4JN19CD004", name="A", batch_year="2022", outcome="higher_studies"),
        prow(usn="4JN19CD005", name="A", batch_year="2022", channel="x", segment="y", email="nope"),
    ]
    out = preview(staff_client, files(people))
    msgs = {(e["row"], e["column"], e["message"]) for e in out["errors"]}
    assert (2, "name", "Required.") in msgs
    assert (2, "batch_year", "Batch year must be a year like 2022.") in msgs
    assert (3, "outcome", "Use job, higher_studies or other.") in msgs
    assert (4, None, "Company and role are needed for a job.") in msgs
    assert (5, "program", "Program is needed for higher studies.") in msgs
    assert (6, "channel", "Use on_campus, off_campus, ppo or referral.") in msgs
    assert (6, "segment", "Use service, product, gcc, startup, core, govt_psu or academia.") in msgs
    assert (6, "email", "Not a valid email.") in msgs
    assert out["new"] == 0


def test_garbage_file_is_an_error_not_a_500(staff_client):
    r = staff_client.post(
        "/api/staff/import/preview", files=[("files", ("x.xlsx", b"not a zip", "application/x"))]
    )
    assert r.status_code == 200 and r.json()["errors"]
    r = staff_client.post(
        "/api/staff/import/preview", files=[("files", ("x.txt", b"hi", "text/plain"))]
    )
    assert r.status_code == 200 and r.json()["errors"]


def test_size_and_row_limits():
    big = b"a" * (2 * 1024 * 1024 + 1)
    assert parse_upload([("people.csv", big)]).errors
    rows = [prow(usn=f"4JN19CD{i:03d}", name="A", batch_year="2022") for i in range(5001)]
    parsed = parse_upload([("people.csv", csv_bytes(P_HEAD, rows))])
    assert any("5000" in e.message for e in parsed.errors)


def test_commit_creates_aggregate_only_unclaimed_staff_verified(staff_client, session):
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["new"] == 3
    people = session.query(Person).order_by(Person.id).all()
    assert len(people) == 3
    for p in people:
        assert p.origin == PersonOrigin.import_
        assert p.visibility == Visibility.aggregate_only
        assert p.claimed is False
    asha = session.query(Person).filter_by(display_name="Asha Rao").one()
    c = session.get(PersonContact, asha.id)
    assert c.usn == "4JN22CD001" and c.email == "asha@example.com"
    evs = session.query(Event).filter_by(person_id=asha.id).all()
    assert {e.kind for e in evs} == {EventKind.job, EventKind.internship}
    assert all(e.verification == Verification.staff_verified for e in session.query(Event))
    intern = next(e for e in evs if e.kind == EventKind.internship)
    skills = {
        s.name for s in session.query(Entity).join(EventSkill, EventSkill.entity_id == Entity.id)
        .filter(EventSkill.event_id == intern.id)
    }
    assert skills == {"Python", "SQL"}
    mita = session.query(Person).filter_by(display_name="Mita S").one()
    other = session.query(Event).filter_by(person_id=mita.id).one()
    assert other.kind == EventKind.other_outcome and other.entity_id is None
    batch = session.query(ImportBatch).one()
    assert batch.filename and batch.counts["new"] == 3 and batch.account_id is not None


def test_job_maps_role_to_entity_and_company_to_org(staff_client, session):
    commit(staff_client, files(GOOD[:1]))
    job = session.query(Event).filter_by(kind=EventKind.job).one()
    role = session.get(Entity, job.entity_id)
    company = session.get(Entity, job.org_entity_id)
    assert (role.kind, role.name) == (EntityKind.role, "Software Engineer")
    assert (company.kind, company.name) == (EntityKind.company, "Infosys")
    assert company.segment.value == "service"
    assert job.channel.value == "on_campus" and job.semester == 8


def test_reimport_is_idempotent(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    n_events = session.query(Event).count()
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert (out["new"], out["updated"], out["unchanged"]) == (0, 0, 3)
    assert session.query(Person).count() == 3 and session.query(Event).count() == n_events
    changed = [GOOD[0][:]] + GOOD[1:]
    changed[0][P_HEAD.index("name")] = "Asha R"
    out = commit(staff_client, files(changed, GOOD_EVENTS))
    assert (out["updated"], out["unchanged"]) == (1, 2)
    assert session.query(Event).count() == n_events
    assert session.query(Person).filter_by(display_name="Asha R").count() == 1


def test_reimport_skips_claimed(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    asha = session.query(Person).filter_by(display_name="Asha Rao").one()
    asha.claimed = True
    session.commit()
    changed = [GOOD[0][:]] + GOOD[1:]
    changed[0][P_HEAD.index("name")] = "Changed"
    out = commit(staff_client, files(changed, GOOD_EVENTS))
    assert out["skipped_claimed"] == 1 and out["unchanged"] == 2
    session.expire_all()
    assert session.get(Person, asha.id).display_name == "Asha Rao"


def test_reimport_skips_erased_usn(staff_client, session):
    session.add(ErasedUsn(usn_hmac=usn_hmac("4JN22CD001")))
    session.commit()
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["skipped_erased"] == 1 and out["new"] == 2
    assert session.query(PersonContact).filter_by(usn="4JN22CD001").count() == 0
    assert session.query(Person).filter_by(display_name="Asha Rao").count() == 0


def test_xlsx_and_csv_give_same_result(staff_client, session):
    a = preview(staff_client, files(GOOD, GOOD_EVENTS))
    x = xlsx_bytes(GOOD, GOOD_EVENTS)
    b = preview(staff_client, [("files", ("data.xlsx", x, "application/octet-stream"))])
    assert a == b and a["new"] == 3


def test_xlsx_numeric_cells(staff_client):
    row = prow(usn="4JN22CD001", name="A")
    row[P_HEAD.index("batch_year")] = 2022.0
    row[P_HEAD.index("outcome_semester")] = 8
    x = xlsx_bytes([row], [])
    out = preview(staff_client, [("files", ("d.xlsx", x, "application/octet-stream"))])
    assert out["errors"] == [] and out["new"] == 1


def test_member_cannot_import(member_client):
    r = member_client.post("/api/staff/import/preview", files=files(GOOD))
    assert r.status_code == 403
    assert member_client.get("/api/staff/import/batches").status_code == 403
    assert member_client.get("/api/staff/import/template/people.csv").status_code == 403


def test_batches_listing(staff_client):
    commit(staff_client, files(GOOD))
    rows = staff_client.get("/api/staff/import/batches").json()
    assert len(rows) == 1 and rows[0]["filename"] == "people.csv"
    assert rows[0]["counts"]["new"] == 3


def test_template_downloads(staff_client):
    for name in [
        "legacy-import-template.xlsx", "people.csv", "events.csv",
        "sample-people.csv", "sample-events.csv",
    ]:
        r = staff_client.get(f"/api/staff/import/template/{name}")
        assert r.status_code == 200 and len(r.content) > 0, name
    assert staff_client.get("/api/staff/import/template/secret.txt").status_code == 404
    assert staff_client.get("/api/staff/import/template/..%2Fimporter.py").status_code == 404


def test_samples_import_cleanly(staff_client):
    from app.pilot import importer
    from pathlib import Path

    d = Path(importer.__file__).parent / "templates"
    f = [
        ("files", ("sample-people.csv", (d / "sample-people.csv").read_bytes(), "text/csv")),
        ("files", ("sample-events.csv", (d / "sample-events.csv").read_bytes(), "text/csv")),
    ]
    out = preview(staff_client, f)
    assert out["errors"] == [] and out["new"] >= 10


def test_no_usn_or_email_in_public_responses(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    from fastapi.testclient import TestClient

    anon = TestClient(staff_client.app)
    bodies = [
        anon.get("/api/branches/CSE/roles").text,
        anon.get("/api/branches/CSE/roles/software-engineer/pathway").text,
        anon.post(
            "/api/twins",
            json={"branch_code": "CSE", "semester": 4, "items": ["Python"], "k": 5},
        ).text,
        anon.get("/api/search?q=Infosys").text,
        anon.get("/api/search?q=4JN22CD001").text,
        anon.get("/api/branches/CSE/river").text,
        anon.get("/api/branches/CSE/constellation").text,
    ]
    blob = "\n".join(bodies).lower()
    for needle in ["4jn19cd", "asha@example.com", "ravi@example.com", "asha rao"]:
        assert needle not in blob
    assert json.loads(bodies[0]) is not None


def test_bad_event_row_holds_back_update(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    before = session.query(Event).count()
    bad = GOOD_EVENTS[:1] + [erow(usn="4JN22CD001", kind="bogus", name="x")]
    out = commit(staff_client, files(GOOD, bad + GOOD_EVENTS[1:]))
    assert out["skipped_errors"] == 1 and out["updated"] == 0
    assert any(
        e["sheet"] == "people" and e["row"] == 2 and e["message"].startswith("Not updated")
        for e in out["errors"]
    )
    session.expire_all()
    assert session.query(Event).count() == before


def test_bad_event_row_still_creates_new_person(staff_client, session):
    bad = GOOD_EVENTS[:1] + [erow(usn="4JN22CD001", kind="bogus", name="x")]
    out = commit(staff_client, files(GOOD[:1], bad))
    assert out["new"] == 1 and out["skipped_errors"] == 0
    assert session.query(Event).count() == 2  # job + valid internship


def test_events_only_bad_row_holds_back(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    before = session.query(Event).count()
    out = commit(staff_client, files([], [erow(usn="4JN19CD002", kind="bogus", name="x")]))
    assert out["skipped_errors"] == 1
    assert session.query(Event).count() == before


def test_non_import_person_not_overwritten(staff_client, session):
    commit(staff_client, files(GOOD[:1]))
    p = session.query(Person).one()
    p.origin = PersonOrigin.seed
    session.commit()
    changed = GOOD[0][:]
    changed[P_HEAD.index("name")] = "Other"
    out = commit(staff_client, files([changed]))
    assert out["skipped_claimed"] == 1 and out["updated"] == 0
    session.expire_all()
    assert session.get(Person, p.id).display_name == "Asha Rao"


def test_duplicate_flagged_after_errored_first_row(staff_client):
    people = [
        prow(usn="4JN22CD001", name="", batch_year="2022"),
        prow(usn="4JN22CD001", name="B", batch_year="2022"),
    ]
    out = preview(staff_client, files(people))
    msgs = {(e["row"], e["message"]) for e in out["errors"]}
    assert (3, "Duplicate USN in this file (first seen on row 2).") in msgs


def test_events_only_erased_usn_counts(staff_client, session):
    session.add(ErasedUsn(usn_hmac=usn_hmac("4JN19CD005")))
    session.commit()
    ev = [erow(usn="4JN19CD005", kind="project", name="X", domain="Web"),
          erow(usn="4JN19CD005", kind="course", name="Y")]
    out = preview(staff_client, files([], ev))
    assert out["skipped_erased"] == 1 and out["errors"] == []


def test_xlsx_blank_rows_hit_hard_cap():
    from app.pilot.importer import HARD_ROW_CAP

    wb = Workbook()
    ws = wb.active
    ws.title = "people"
    ws.append(P_HEAD)
    for i in range(2, HARD_ROW_CAP + 50):
        ws.cell(row=i, column=1, value=" ")
    out = io.BytesIO()
    wb.save(out)
    parsed = parse_upload([("d.xlsx", out.getvalue())])
    assert any("Too many rows" in e.message for e in parsed.errors)
    assert parsed.people == []


def test_unknown_branch_is_a_clean_error_not_a_500(make_member_client, monkeypatch, session):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    c = make_member_client("boss@example.com")  # no CSE branch row
    for path in ("preview", "commit"):
        r = c.post(f"/api/staff/import/{path}", files=files(GOOD, GOOD_EVENTS))
        assert r.status_code == 409 and "not set up" in r.json()["detail"]


def test_blank_outcome_semester_defaults_to_8(staff_client, session):
    rows = [prow(usn="4JN22CD001", name="Asha Rao", batch_year="2023", outcome="job",
                 company="Infosys", role="Software Engineer")]
    commit(staff_client, files(rows))
    ev = session.query(Event).filter_by(kind=EventKind.job).one()
    assert ev.semester == 8


def test_people_only_reimport_keeps_non_outcome_events(staff_client, session):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    kinds = lambda: sorted(e.kind.value for e in session.query(Event))  # noqa: E731
    before = kinds()
    # same people, no events file: nothing changed (preview and commit agree)
    out = preview(staff_client, files(GOOD))
    assert (out["updated"], out["unchanged"]) == (0, 3)
    out = commit(staff_client, files(GOOD))
    assert (out["updated"], out["unchanged"]) == (0, 3)
    session.expire_all()
    assert kinds() == before
    # change only Asha's outcome: updated, internship stays, outcome replaced
    changed = [GOOD[0][:]] + GOOD[1:]
    changed[0][P_HEAD.index("company")] = "TCS"
    out = commit(staff_client, files(changed))
    assert (out["updated"], out["unchanged"]) == (1, 2)
    session.expire_all()
    asha = session.query(Person).filter_by(display_name="Asha Rao").one()
    got = sorted(e.kind.value for e in session.query(Event).filter_by(person_id=asha.id))
    assert got == ["internship", "job"]


def test_department_usn_replaces_typed_student_usn(staff_client, session):
    from tests.test_pathway_service import make_person

    b = session.query(Branch).filter_by(code="CSE").one()
    typer = make_person(session, b, "Typer", batch_year=2030)
    keep = make_person(session, b, "Keeper", batch_year=2030)
    session.add(StudentUsn(person_id=typer.id, branch_id=b.id, usn="4JN22CD001"))
    session.add(StudentUsn(person_id=keep.id, branch_id=b.id, usn="4JN19CD099"))
    session.commit()
    preview(staff_client, files(GOOD, GOOD_EVENTS))
    assert session.query(StudentUsn).count() == 2  # preview writes nothing
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    with Session(test_engine) as other:
        assert other.query(StudentUsn).filter_by(usn="4JN22CD001").count() == 0
        assert other.query(StudentUsn).filter_by(person_id=keep.id).count() == 1
        holder = other.query(PersonContact).filter_by(usn="4JN22CD001").one()
        assert holder.person_id != typer.id


def test_typed_usn_survives_failed_import(staff_client, session, monkeypatch):
    from app.pilot import importer
    from tests.test_pathway_service import make_person

    b = session.query(Branch).filter_by(code="CSE").one()
    typer = make_person(session, b, "Typer", batch_year=2030)
    session.add(StudentUsn(person_id=typer.id, branch_id=b.id, usn="4JN22CD001"))
    session.commit()

    def boom(*a, **k):
        raise RuntimeError("boom")

    monkeypatch.setattr(importer, "_write_events", boom)
    with pytest.raises(RuntimeError):
        staff_client.post("/api/staff/import/commit", files=files(GOOD, GOOD_EVENTS))
    with Session(test_engine) as other:
        assert other.query(StudentUsn).filter_by(usn="4JN22CD001").count() == 1
        assert other.query(PersonContact).count() == 0
