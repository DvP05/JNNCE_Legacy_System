from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.models import (
    Consent,
    ConsentPurpose,
    ErasedUsn,
    Person,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    RoadmapStep,
    StudentTarget,
    StudentUsn,
)
from app.path.sharing import is_sharing
from app.pilot.usn import usn_hmac
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import make_branch, make_person

YEAR = datetime.now(UTC).year
NOT_LISTED = "Your department hasn't listed a proctor for you yet."


def _world(session):
    b = make_branch(session)
    dept = make_person(session, b, "Dept", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=dept.id, branch_id=b.id, usn="4JN22CD001", email="d@x.com"))
    selfp = make_person(session, b, "Self", batch_year=YEAR + 1)
    proctor = Proctor(branch_id=b.id, email="p@example.com", name="Dr Rao")
    session.add(proctor)
    session.flush()
    session.commit()
    return b, dept, selfp, proctor


def test_department_usn_not_asked(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, dept, "dept@example.com")
    s = c.get("/api/me/share").json()
    assert s == {
        "sharing": False, "usn_known": True, "usn_source": "department",
        "proctor_name": None, "notice": None,
    }
    r = c.put("/api/me/share", json={"sharing": True})
    assert r.status_code == 200 and r.json()["sharing"] is True
    assert r.json()["notice"] == NOT_LISTED


def test_self_service_must_give_usn(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, selfp, "self@example.com")
    r = c.put("/api/me/share", json={"sharing": True})
    assert r.status_code == 422 and r.json()["detail"] == "Enter your USN to share with your proctor."
    r = c.put("/api/me/share", json={"sharing": True, "usn": "nonsense"})
    assert r.status_code == 422 and r.json()["detail"] == "Not a valid VTU USN (e.g. 4JN22CD001)."
    assert not is_sharing(session, selfp.id)
    r = c.put("/api/me/share", json={"sharing": True, "usn": " 4jn22 cd002 "})
    assert r.status_code == 200
    body = r.json()
    assert body["usn_known"] and body["usn_source"] == "you" and body["sharing"]
    assert "4JN22CD002" not in r.text and "4jn22" not in r.text.lower()
    assert "4JN22CD002" not in c.get("/api/me/share").text


def test_usn_conflict(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, selfp, "self@example.com")
    r = c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD001"})
    assert r.status_code == 409 and r.json()["detail"] == "This USN is already linked; ask your department."
    other = make_person(session, b, "Other", batch_year=YEAR + 1)
    session.add(StudentUsn(person_id=other.id, branch_id=b.id, usn="4JN22CD003"))
    session.commit()
    r = c.put("/api/me/share", json={"sharing": True, "usn": "4jn22cd003"})
    assert r.status_code == 409
    assert session.query(StudentUsn).filter_by(person_id=selfp.id).count() == 0
    assert not is_sharing(session, selfp.id)


def test_consent_recorded_withdrawn_and_durable(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, dept, "dept@example.com")
    c.put("/api/me/share", json={"sharing": True})
    c.put("/api/me/share", json={"sharing": True})
    with Session(test_engine) as other:
        rows = other.query(Consent).filter_by(
            person_id=dept.id, purpose=ConsentPurpose.proctor_sharing
        ).all()
        assert len(rows) == 1 and rows[0].withdrawn_at is None
        assert is_sharing(other, dept.id)
    assert c.put("/api/me/share", json={"sharing": False}).json()["sharing"] is False
    with Session(test_engine) as other:
        row = other.query(Consent).filter_by(person_id=dept.id, purpose=ConsentPurpose.proctor_sharing).one()
        assert row.withdrawn_at is not None
        assert not is_sharing(other, dept.id)
    c.put("/api/me/share", json={"sharing": True})
    with Session(test_engine) as other:
        assert other.query(Consent).filter_by(person_id=dept.id, purpose=ConsentPurpose.proctor_sharing).count() == 2


def test_proctor_name_and_block(session):
    b, dept, selfp, proctor = _world(session)
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD001", mentee_name="Dept"))
    session.commit()
    c = attach_account(session, dept, "dept@example.com")
    r = c.put("/api/me/share", json={"sharing": True}).json()
    assert r["proctor_name"] == "Dr Rao" and r["notice"] is None
    session.add(ProctorBlock(proctor_id=proctor.id, person_id=dept.id))
    session.commit()
    r = c.get("/api/me/share").json()
    assert r["proctor_name"] is None and r["notice"] == NOT_LISTED


def test_non_student_403(session):
    b, dept, selfp, proctor = _world(session)
    old = make_person(session, b, "Old", batch_year=2019)
    session.commit()
    c = attach_account(session, old, "old@example.com")
    assert c.get("/api/me/share").status_code == 403
    assert c.put("/api/me/share", json={"sharing": False}).status_code == 403


def test_export_includes_path(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, dept, "dept@example.com")
    c.post("/api/me/roadmap", json={"title": "A"})
    out = c.get("/api/me/export").json()
    assert out["target"] is None and out["usn_linked"] is True
    assert [s["title"] for s in out["roadmap"]] == ["A"]
    assert "4JN22CD001" not in c.get("/api/me/export").text


def _path_rows(session, p, b, proctor):
    session.add(StudentTarget(person_id=p.id, role_entity_id=_role(session)))
    session.add(RoadmapStep(person_id=p.id, title="x", position=0))
    session.add(ProctorBlock(proctor_id=proctor.id, person_id=p.id))
    session.commit()


def _role(session):
    from app.entities import resolve_entity
    from app.models import EntityKind

    e = resolve_entity(session, EntityKind.role, "Software Engineer")
    session.flush()
    return e.id


def test_self_erase_deletes_typed_usn_without_suppressing_it(session):
    b, dept, selfp, proctor = _world(session)
    pid = selfp.id
    c = attach_account(session, selfp, "self@example.com")
    c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD009"})
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD009", mentee_name="S"))
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD010", mentee_name="Keep"))
    _path_rows(session, selfp, b, proctor)
    r = c.request("DELETE", "/api/me", json={"confirm": "self@example.com"})
    assert r.status_code == 204
    with Session(test_engine) as other:
        assert other.get(Person, pid) is None
        for model in (StudentTarget, RoadmapStep, StudentUsn, ProctorBlock):
            assert other.query(model).filter_by(person_id=pid).count() == 0
        # A typed USN is unverified: the sheet rows stay and nothing is suppressed.
        assert sorted(m.usn for m in other.query(ProctorMentee).all()) == ["4JN22CD009", "4JN22CD010"]
        assert other.query(ErasedUsn).count() == 0


def test_typed_usn_squatter_erase_cannot_knock_owner_off_sheet(session):
    """B types A's USN (A is on the sheet, A has no person_contact), then B self-erases."""
    b, dept, selfp, proctor = _world(session)
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD050", mentee_name="A"))
    session.commit()
    squatter = attach_account(session, selfp, "self@example.com")
    assert squatter.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD050"}).status_code == 200
    r = squatter.request("DELETE", "/api/me", json={"confirm": "self@example.com"})
    assert r.status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorMentee).filter_by(usn="4JN22CD050").count() == 1
        assert other.query(ErasedUsn).filter_by(usn_hmac=usn_hmac("4JN22CD050")).count() == 0
        assert other.query(StudentUsn).filter_by(usn="4JN22CD050").count() == 0


def test_staff_erase_removes_path_rows_and_suppresses_department_usn(session):
    from app.pilot.erase import erase_imported_person

    b, dept, selfp, proctor = _world(session)
    pid = dept.id
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD001", mentee_name="D"))
    _path_rows(session, dept, b, proctor)
    erase_imported_person(session, None, pid, "Dept")
    session.commit()
    with Session(test_engine) as other:
        for model in (StudentTarget, RoadmapStep, ProctorBlock):
            assert other.query(model).filter_by(person_id=pid).count() == 0
        assert other.query(ProctorMentee).count() == 0
        assert other.query(ErasedUsn).filter_by(usn_hmac=usn_hmac("4JN22CD001")).count() == 1


def test_suppress_person_ignores_typed_usn(session):
    from app.pilot.erase import suppress_person

    b, dept, selfp, proctor = _world(session)
    session.add(StudentUsn(person_id=selfp.id, branch_id=b.id, usn="4JN22CD077"))
    session.commit()
    suppress_person(session, selfp.id)
    session.commit()
    assert session.query(ErasedUsn).count() == 0


def test_withdraw_clears_every_active_sharing_consent(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, dept, "dept@example.com")
    assert c.put("/api/me/share", json={"sharing": True}).status_code == 200
    first = session.query(Consent).filter_by(person_id=dept.id, purpose=ConsentPurpose.proctor_sharing).one()
    # Simulate the race that left two active rows: a duplicate grant.
    session.add(Consent(
        account_id=first.account_id, person_id=dept.id, purpose=ConsentPurpose.proctor_sharing
    ))
    session.commit()
    assert session.query(Consent).filter_by(
        person_id=dept.id, purpose=ConsentPurpose.proctor_sharing, withdrawn_at=None
    ).count() == 2
    assert c.put("/api/me/share", json={"sharing": False}).json()["sharing"] is False
    with Session(test_engine) as other:
        assert other.query(Consent).filter_by(
            person_id=dept.id, purpose=ConsentPurpose.proctor_sharing, withdrawn_at=None
        ).count() == 0
        assert not is_sharing(other, dept.id)


def test_withdraw_deletes_typed_usn(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, selfp, "self@example.com")
    assert c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD020"}).status_code == 200
    r = c.put("/api/me/share", json={"sharing": False})
    assert r.status_code == 200
    assert r.json() == {
        "sharing": False, "usn_known": False, "usn_source": None, "proctor_name": None, "notice": None,
    }
    with Session(test_engine) as other:
        assert other.query(StudentUsn).filter_by(person_id=selfp.id).count() == 0
    r = c.put("/api/me/share", json={"sharing": True})
    assert r.status_code == 422 and r.json()["detail"] == "Enter your USN to share with your proctor."


def test_withdraw_keeps_department_usn(session):
    b, dept, selfp, proctor = _world(session)
    c = attach_account(session, dept, "dept@example.com")
    c.put("/api/me/share", json={"sharing": True})
    r = c.put("/api/me/share", json={"sharing": False}).json()
    assert r["usn_known"] is True and r["usn_source"] == "department"
    with Session(test_engine) as other:
        assert other.query(PersonContact).filter_by(person_id=dept.id, usn="4JN22CD001").count() == 1
    assert c.put("/api/me/share", json={"sharing": True}).status_code == 200


def test_squatter_withdraw_frees_usn_for_real_student(session):
    b, dept, selfp, proctor = _world(session)
    session.add(ProctorMentee(proctor_id=proctor.id, branch_id=b.id, usn="4JN22CD060", mentee_name="Real"))
    real = make_person(session, b, "Real", batch_year=YEAR + 1)
    session.commit()
    squatter = attach_account(session, selfp, "self@example.com")
    real_c = attach_account(session, real, "real@example.com")
    assert squatter.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD060"}).status_code == 200
    assert real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD060"}).status_code == 409
    assert squatter.put("/api/me/share", json={"sharing": False}).status_code == 200
    r = real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD060"})
    assert r.status_code == 200 and r.json()["proctor_name"] == "Dr Rao"
