import csv
import io
from datetime import UTC, datetime, timedelta

from openpyxl import Workbook
from sqlalchemy.orm import Session

from app.models import (
    ErasedUsn,
    ImportBatch,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    StudentTarget,
)
from app.pilot import stats
from app.pilot.usn import usn_hmac
from app.proctor.importer import PROCTOR_COLUMNS
from tests.conftest import attach_account, test_engine
from tests.test_import import staff_client  # noqa: F401
from tests.test_pathway_service import make_person

YEAR = datetime.now(UTC).year
PRE = "/api/staff/proctor-import/preview"
COM = "/api/staff/proctor-import/commit"


def row(email="rao@example.com", pname="Dr Rao", usn="4JN26CS001", mname="Asha", year=YEAR + 1):
    return [email, pname, usn, mname, str(year)]


def csv_files(rows, name="proctors.csv"):
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(PROCTOR_COLUMNS)
    w.writerows(rows)
    return [("files", (name, buf.getvalue().encode(), "text/csv"))]


def xlsx_files(rows):
    wb = Workbook()
    ws = wb.active
    ws.append(PROCTOR_COLUMNS)
    for r in rows:
        ws.append(r)
    out = io.BytesIO()
    wb.save(out)
    return [("files", ("p.xlsx", out.getvalue(), "application/octet-stream"))]


GOOD = [
    row(),
    row(usn="4JN26CS002", mname="Bala"),
    row(email="iyer@example.com", pname="Dr Iyer", usn="4JN26CS003", mname="Chitra"),
]


def preview(c, f):
    r = c.post(PRE, files=f)
    assert r.status_code == 200, r.text
    return r.json()


def commit(c, f):
    r = c.post(COM, files=f)
    assert r.status_code == 200, r.text
    return r.json()


def msgs(out):
    return [(e["row"], e["column"], e["message"]) for e in out["errors"]]


def test_preview_counts_and_writes_nothing(staff_client, session):
    out = preview(staff_client, csv_files(GOOD))
    assert out == {"proctors": 2, "mentees": 3, "matched_students": 0, "skipped_erased": 0, "committed": False,
                   "errors": []}
    assert session.query(Proctor).count() == 0
    assert session.query(ProctorMentee).count() == 0
    assert session.query(ImportBatch).count() == 0


def test_error_messages_exact(staff_client):
    rows = [
        ["", "Dr X", "4JN26CS001", "A", "2027"],                       # row 2
        ["bad", "Dr X", "4JN26CS002", "A", "2027"],                    # row 3
        ["x@example.com", "Dr X", "NOPE", "A", "2027"],                # row 4
        ["x@example.com", "Dr X", "4JN26CS005", "A", "2027"],          # row 5 ok
        ["y@example.com", "Dr Y", "4jn26cs005", "B", "2027"],          # row 6 dup
        ["x@example.com", "Dr X", "4JN26CS006", "A", "1999"],          # row 7
        ["x@example.com", "Dr X", "4JN26CS007", "A", "soon"],          # row 8
        ["x@example.com", "", "4JN26CS008", "", "2027"],               # row 9 x2
    ]
    out = preview(staff_client, csv_files(rows))
    assert msgs(out) == [
        (2, "proctor_email", "Required."),
        (3, "proctor_email", "Not a valid email."),
        (4, "mentee_usn", "Not a valid VTU USN (e.g. 4JN19CS001)."),
        (6, "mentee_usn", "This student is listed twice (first on row 5)."),
        (7, "mentee_batch_year", "Batch year must be a year like 2027."),
        (8, "mentee_batch_year", "Batch year must be a year like 2027."),
        (9, "proctor_name", "Required."),
        (9, "mentee_name", "Required."),
    ]
    assert out["mentees"] == 1


def test_batch_year_optional(staff_client, session):
    r = row()
    r[4] = ""
    out = commit(staff_client, csv_files([r]))
    assert out["errors"] == []
    assert session.query(ProctorMentee).one().mentee_batch_year is None


def test_commit_writes_normalized_and_durable(staff_client):
    out = commit(staff_client, csv_files([row(email="  Rao@Example.COM ")]))
    assert out["proctors"] == 1 and out["mentees"] == 1
    with Session(test_engine) as s:
        p = s.query(Proctor).one()
        assert p.email == "rao@example.com"
        m = s.query(ProctorMentee).one()
        assert (m.usn, m.mentee_name, m.mentee_batch_year) == ("4JN26CS001", "Asha", YEAR + 1)
        assert s.query(ImportBatch).count() == 1


def test_reimport_replaces_keeps_discussed_and_blocks(staff_client, session):
    commit(staff_client, csv_files(GOOD))
    rao = session.query(Proctor).filter_by(email="rao@example.com").one()
    iyer = session.query(Proctor).filter_by(email="iyer@example.com").one()
    when = datetime.now(UTC) - timedelta(days=3)
    session.query(ProctorMentee).filter_by(usn="4JN26CS001").one().last_discussed_at = when
    session.query(ProctorMentee).filter_by(usn="4JN26CS003").one().last_discussed_at = when
    stu = make_person(session, _branch(session), "Blk", batch_year=YEAR + 1)
    session.add_all([ProctorBlock(proctor_id=rao.id, person_id=stu.id),
                     ProctorBlock(proctor_id=iyer.id, person_id=stu.id)])
    session.commit()
    rao_id = rao.id

    # Iyer dropped; Rao keeps 001, loses 002, gains 004; 003 moves to Rao.
    new = [row(), row(usn="4JN26CS004", mname="Dev"),
           row(usn="4JN26CS003", mname="Chitra")]
    out = commit(staff_client, csv_files(new))
    assert out["proctors"] == 1 and out["mentees"] == 3
    with Session(test_engine) as s:
        assert [p.email for p in s.query(Proctor)] == ["rao@example.com"]
        assert s.query(Proctor).one().id == rao_id
        m = {x.usn: x for x in s.query(ProctorMentee)}
        assert set(m) == {"4JN26CS001", "4JN26CS003", "4JN26CS004"}
        assert m["4JN26CS001"].last_discussed_at is not None
        assert m["4JN26CS003"].last_discussed_at is None  # different proctor now
        assert m["4JN26CS004"].last_discussed_at is None
        blocks = s.query(ProctorBlock).all()
        assert [(b.proctor_id, b.person_id) for b in blocks] == [(rao_id, stu.id)]


def _branch(session):
    from app.models import Branch

    return session.query(Branch).filter_by(code="CSE").one()


def test_erased_usn_skipped(staff_client, session):
    session.add(ErasedUsn(usn_hmac=usn_hmac("4JN26CS002")))
    session.commit()
    f = csv_files(GOOD)
    out = preview(staff_client, f)
    assert out["skipped_erased"] == 1 and out["mentees"] == 2 and out["errors"] == []
    out = commit(staff_client, csv_files(GOOD))
    assert out["skipped_erased"] == 1
    with Session(test_engine) as s:
        assert {m.usn for m in s.query(ProctorMentee)} == {"4JN26CS001", "4JN26CS003"}


def _sharing_student(session, usn="4JN26CS001", email="s1@example.com"):
    b = _branch(session)
    p = make_person(session, b, "Stu", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=p.id, branch_id=b.id, usn=usn, email=email))
    session.commit()
    c = attach_account(session, p, email)
    return p, c


def test_matched_students_counts_sharing_only(staff_client, session):
    p, c = _sharing_student(session)
    q = make_person(session, _branch(session), "Quiet", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=q.id, branch_id=q.branch_id, usn="4JN26CS002",
                              email="q@example.com"))
    session.commit()
    attach_account(session, q, "q@example.com")
    assert preview(staff_client, csv_files(GOOD))["matched_students"] == 0
    assert c.put("/api/me/share", json={"sharing": True}).status_code == 200
    assert preview(staff_client, csv_files(GOOD))["matched_students"] == 1
    assert commit(staff_client, csv_files(GOOD))["matched_students"] == 1


def test_xlsx_and_csv_same_result(staff_client, session):
    a = preview(staff_client, csv_files(GOOD))
    b = preview(staff_client, xlsx_files(GOOD))
    assert a == b
    # numeric year cell
    r = row()
    r[4] = float(YEAR + 1)
    assert preview(staff_client, xlsx_files([r]))["errors"] == []


def test_bad_inputs_do_not_500(staff_client):
    out = preview(staff_client, [("files", ("x.xlsx", b"nope", "application/x"))])
    assert out["errors"]
    out = preview(staff_client, [("files", ("x.txt", b"nope", "text/plain"))])
    assert out["errors"]
    h = [("files", ("p.csv", b"proctor_email,proctor_name\na@b.co,X\n", "text/csv"))]
    out = preview(staff_client, h)
    assert any(e["message"].startswith("Missing column") for e in out["errors"])


def test_member_forbidden(member_client):
    assert member_client.post(PRE, files=csv_files(GOOD)).status_code == 403
    assert member_client.post(COM, files=csv_files(GOOD)).status_code == 403
    assert member_client.get("/api/staff/proctor-import/template/proctors.csv").status_code == 403


def test_templates(staff_client):
    for name in ("proctors.csv", "sample-proctors.csv"):
        r = staff_client.get(f"/api/staff/proctor-import/template/{name}")
        assert r.status_code == 200
        assert r.text.splitlines()[0] == ",".join(PROCTOR_COLUMNS)
    assert staff_client.get("/api/staff/proctor-import/template/../x").status_code in (404, 405)
    assert staff_client.get("/api/staff/proctor-import/template/nope.csv").status_code == 404


def test_sample_sheet_previews_clean(staff_client):
    r = staff_client.get("/api/staff/proctor-import/template/sample-proctors.csv")
    out = preview(staff_client, [("files", ("sample-proctors.csv", r.content, "text/csv"))])
    assert out["errors"] == [] and out["mentees"] >= 4
    assert "e2e-proctor@example.com" in r.text


def test_new_stats(staff_client, session):
    b = _branch(session)
    base = stats.pilot_stats(session)
    assert (base.students_with_target, base.students_sharing, base.discussions_30d) == (0, 0, 0)
    p, c = _sharing_student(session)
    q = make_person(session, b, "Alum", batch_year=2015)
    from app.models import Entity, EntityKind

    role = Entity(kind=EntityKind.role, key="se", name="SE")
    session.add(role)
    session.flush()
    session.add_all([StudentTarget(person_id=p.id, role_entity_id=role.id),
                     StudentTarget(person_id=q.id, role_entity_id=role.id)])
    session.commit()
    assert c.put("/api/me/share", json={"sharing": True}).status_code == 200
    commit(staff_client, csv_files(GOOD))
    now = datetime.now(UTC)
    ms = {m.usn: m for m in session.query(ProctorMentee)}
    ms["4JN26CS001"].last_discussed_at = now - timedelta(days=2)
    ms["4JN26CS002"].last_discussed_at = now - timedelta(days=40)
    session.commit()
    s = stats.pilot_stats(session)
    assert (s.students_with_target, s.students_sharing, s.discussions_30d) == (1, 1, 1)
    r = staff_client.get("/api/staff/pilot-stats").json()
    assert r["students_with_target"] == 1 and r["discussions_30d"] == 1


def test_commit_with_error_row_refuses_and_keeps_everything(staff_client, session):
    commit(staff_client, csv_files(GOOD))
    rao = session.query(Proctor).filter_by(email="rao@example.com").one()
    stu = make_person(session, _branch(session), "Blk", batch_year=YEAR + 1)
    session.add(ProctorBlock(proctor_id=rao.id, person_id=stu.id))
    session.query(ProctorMentee).filter_by(usn="4JN26CS001").one().last_discussed_at = datetime.now(UTC)
    session.commit()
    bad = [row(usn="BAD"), row(usn="4JN26CS002", mname="Bala")]
    out = commit(staff_client, csv_files(bad))
    assert out["committed"] is False and out["errors"]
    with Session(test_engine) as s:
        assert s.query(Proctor).count() == 2
        assert {m.usn for m in s.query(ProctorMentee)} == {"4JN26CS001", "4JN26CS002", "4JN26CS003"}
        assert s.query(ProctorMentee).filter_by(usn="4JN26CS001").one().last_discussed_at is not None
        assert s.query(ProctorBlock).count() == 1
    assert commit(staff_client, csv_files([]))["committed"] is False
    assert preview(staff_client, csv_files(GOOD))["committed"] is False
    assert commit(staff_client, csv_files(GOOD))["committed"] is True


def test_reimport_updates_proctor_name(staff_client, session):
    commit(staff_client, csv_files([row()]))
    commit(staff_client, csv_files([row(pname="Dr Meera Rao")]))
    with Session(test_engine) as s:
        assert s.query(Proctor).one().name == "Dr Meera Rao"
