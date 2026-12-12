from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.config import settings
from app.models import PersonContact, ProctorMentee, StudentUsn
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import make_person
from tests.test_proctor_view import _mentee, _staff, _world

YEAR = datetime.now(UTC).year
NOTHING = "No typed USN to release."


def _release(staff, pid, mid):
    return staff.post(f"/api/staff/proctors/{pid}/mentees/{mid}/release-usn")


def _squat(session, w, usn="4JN22CD040"):
    squatter = make_person(session, w["b"], "Squatter Account", batch_year=YEAR + 1)
    real = make_person(session, w["b"], "Real Account", batch_year=YEAR + 1)
    session.add(ProctorMentee(proctor_id=w["a"].id, branch_id=w["b"].id, usn=usn,
                              mentee_name="Real Sheet"))
    session.commit()
    sq_c = attach_account(session, squatter, "squat@example.com")
    assert sq_c.put("/api/me/share", json={"sharing": True, "usn": usn}).status_code == 200
    real_c = attach_account(session, real, "real@example.com")
    return squatter, real_c


def _staff_rows(staff, w):
    r = staff.get(f"/api/staff/proctors/{w['a'].id}/view")
    assert r.status_code == 200
    return {row["mentee_name"]: row for row in r.json()}


def test_release_frees_typed_usn_and_is_durable(session, make_member_client, monkeypatch):
    w = _world(session)
    staff = _staff(make_member_client, monkeypatch)
    squatter, real_c = _squat(session, w)
    assert real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD040"}).status_code == 409
    assert _staff_rows(staff, w)["Real Sheet"]["typed_usn_match"] is True
    mid = _mentee(session, "4JN22CD040").id
    assert _release(staff, w["a"].id, mid).status_code == 204
    with Session(test_engine) as other:
        assert other.query(StudentUsn).filter_by(person_id=squatter.id).count() == 0
    assert real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD040"}).status_code == 200


def test_second_release_is_409_after_real_student_takes_nothing_typed(
    session, make_member_client, monkeypatch
):
    w = _world(session)
    staff = _staff(make_member_client, monkeypatch)
    _squat(session, w)
    mid = _mentee(session, "4JN22CD040").id
    assert _release(staff, w["a"].id, mid).status_code == 204
    r = _release(staff, w["a"].id, mid)
    assert r.status_code == 409 and r.json()["detail"] == NOTHING


def test_department_usn_is_never_released(session, make_member_client, monkeypatch):
    w = _world(session)
    staff = _staff(make_member_client, monkeypatch)
    dept = make_person(session, w["b"], "Dept Account", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=dept.id, branch_id=w["b"].id, usn="4JN22CD041", email="d@x.com"))
    session.add(StudentUsn(person_id=dept.id, branch_id=w["b"].id, usn="4JN22CD041"))
    session.add(ProctorMentee(proctor_id=w["a"].id, branch_id=w["b"].id, usn="4JN22CD041",
                              mentee_name="Dept Sheet"))
    session.commit()
    dept_c = attach_account(session, dept, "dept@example.com")
    assert dept_c.put("/api/me/share", json={"sharing": True}).status_code == 200
    assert _staff_rows(staff, w)["Dept Sheet"]["typed_usn_match"] is False
    mid = _mentee(session, "4JN22CD041").id
    r = _release(staff, w["a"].id, mid)
    assert r.status_code == 409 and r.json()["detail"] == NOTHING
    with Session(test_engine) as other:
        assert other.query(PersonContact).filter_by(person_id=dept.id).count() == 1
        assert other.query(StudentUsn).filter_by(person_id=dept.id).count() == 1


def test_unshared_or_unmatched_row_is_409(session, make_member_client, monkeypatch):
    w = _world(session)
    staff = _staff(make_member_client, monkeypatch)
    rows = _staff_rows(staff, w)
    assert rows["Nopers Sheet"]["typed_usn_match"] is False
    assert rows["Quiet Sheet"]["typed_usn_match"] is False
    for usn in ("4JN22CD002", "4JN22CD003"):
        r = _release(staff, w["a"].id, _mentee(session, usn).id)
        assert r.status_code == 409 and r.json()["detail"] == NOTHING
    # A typed USN that is private (not sharing) is not releasable either.
    w["stu_c"].put("/api/me/share", json={"sharing": False})
    r = _release(staff, w["a"].id, _mentee(session, "4JN22CD001").id)
    assert r.status_code == 409 and r.json()["detail"] == NOTHING


def test_release_scoping_404(session, make_member_client, monkeypatch):
    w = _world(session)
    staff = _staff(make_member_client, monkeypatch)
    theirs = _mentee(session, "4JN22CD009").id
    assert _release(staff, w["a"].id, theirs).status_code == 404
    assert _release(staff, 999999, theirs).status_code == 404


def test_proctor_json_has_no_typed_usn_match(session, make_member_client, monkeypatch):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    rows = rao.get("/api/proctor/mentees").json()
    assert rows and all("typed_usn_match" not in row for row in rows)
    mid = _mentee(session, "4JN22CD001").id
    assert "typed_usn_match" not in rao.get(f"/api/proctor/mentees/{mid}").text
    staff = _staff(make_member_client, monkeypatch)
    assert _staff_rows(staff, w)["Stu Sheet"]["typed_usn_match"] is True
    assert rao.post(f"/api/staff/proctors/{w['a'].id}/mentees/{mid}/release-usn").status_code == 403


def test_member_gets_403(session, make_member_client, monkeypatch):
    w = _world(session)
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    mid = _mentee(session, "4JN22CD001").id
    member = make_member_client("nobody@example.com")
    assert _release(member, w["a"].id, mid).status_code == 403
    assert _release(w["stu_c"], w["a"].id, mid).status_code == 403
    with Session(test_engine) as other:
        assert other.query(StudentUsn).filter_by(person_id=w["stu"].id).count() == 1
