from datetime import date

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    Entity,
    EntityKind,
    LinkSendMode,
    Person,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    RoadmapStep,
    StepStatus,
    StudentTarget,
    StudentUsn,
)
from app.path.students import (
    PathError,
    is_student,
    path_person,
    require_path_writer,
    require_student,
    student_usn_for,
)
from app.profile.service import CLAIM_WAITING
from tests.test_pathway_service import make_branch, make_person


def test_is_student_includes_final_year():
    assert is_student(Person(batch_year=2026), today=date(2026, 12, 10))
    assert is_student(Person(batch_year=2028), today=date(2026, 12, 10))
    assert not is_student(Person(batch_year=2025), today=date(2026, 12, 10))


def _acct(session, person=None, email="s@example.com"):
    a = Account(email=email, person_id=person.id if person else None)
    session.add(a)
    session.flush()
    return a


def test_student_usn_prefers_person_contact(session):
    b = make_branch(session)
    p = make_person(session, b, "A", batch_year=2028)
    assert student_usn_for(session, p.id) is None
    session.add(StudentUsn(person_id=p.id, branch_id=b.id, usn="4JN28CD002"))
    session.flush()
    assert student_usn_for(session, p.id) == "4JN28CD002"
    session.add(PersonContact(person_id=p.id, branch_id=b.id, usn="4JN28CD001"))
    session.flush()
    assert student_usn_for(session, p.id) == "4JN28CD001"


def test_one_proctor_per_usn(session):
    b = make_branch(session)
    p1 = Proctor(branch_id=b.id, email="p1@example.com", name="P1")
    p2 = Proctor(branch_id=b.id, email="p2@example.com", name="P2")
    session.add_all([p1, p2])
    session.flush()
    session.add(ProctorMentee(proctor_id=p1.id, branch_id=b.id, usn="4JN28CD001", mentee_name="M"))
    session.flush()
    session.add(ProctorMentee(proctor_id=p2.id, branch_id=b.id, usn="4JN28CD001", mentee_name="M"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_proctor_unique_email_per_branch(session):
    b = make_branch(session)
    session.add(Proctor(branch_id=b.id, email="p@example.com", name="P"))
    session.flush()
    session.add(Proctor(branch_id=b.id, email="p@example.com", name="Q"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_student_usn_unique_per_branch(session):
    b = make_branch(session)
    p1 = make_person(session, b, "A")
    p2 = make_person(session, b, "B")
    session.add(StudentUsn(person_id=p1.id, branch_id=b.id, usn="4JN28CD001"))
    session.flush()
    session.add(StudentUsn(person_id=p2.id, branch_id=b.id, usn="4JN28CD001"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_step_defaults(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    s = RoadmapStep(person_id=p.id, title="Learn SQL", position=0)
    session.add(s)
    session.flush()
    assert s.status == StepStatus.planned
    assert s.created_at is not None


def test_student_rows_cascade_on_person_delete(session):
    b = make_branch(session)
    p = make_person(session, b, "A", batch_year=2028)
    role = Entity(kind=EntityKind.role, key="swe", name="SWE")
    pr = Proctor(branch_id=b.id, email="p@example.com", name="P")
    session.add_all([role, pr])
    session.flush()
    session.add_all(
        [
            StudentTarget(person_id=p.id, role_entity_id=role.id),
            RoadmapStep(person_id=p.id, title="x", position=0),
            StudentUsn(person_id=p.id, branch_id=b.id, usn="4JN28CD009"),
            ProctorBlock(proctor_id=pr.id, person_id=p.id),
        ]
    )
    session.commit()
    pid = p.id
    session.delete(session.get(Person, pid))
    session.commit()
    session.expire_all()
    assert session.get(StudentTarget, pid) is None
    assert session.query(RoadmapStep).filter_by(person_id=pid).count() == 0
    assert session.get(StudentUsn, pid) is None
    assert session.query(ProctorBlock).filter_by(person_id=pid).count() == 0


def test_mentee_cascades_with_proctor(session):
    b = make_branch(session)
    pr = Proctor(branch_id=b.id, email="p@example.com", name="P")
    session.add(pr)
    session.flush()
    session.add(ProctorMentee(proctor_id=pr.id, branch_id=b.id, usn="4JN28CD001", mentee_name="M"))
    session.commit()
    session.delete(session.get(Proctor, pr.id))
    session.commit()
    assert session.query(ProctorMentee).count() == 0


def test_path_person_and_require_student(session):
    b = make_branch(session)
    with pytest.raises(PathError) as e:
        path_person(session, _acct(session))
    assert (e.value.status, e.value.detail) == (404, "Create your profile first.")
    old = make_person(session, b, "Old", batch_year=2020)
    with pytest.raises(PathError) as e:
        require_student(session, _acct(session, old, "o@example.com"))
    assert (e.value.status, e.value.detail) == (403, "My path is for current students.")
    cur = make_person(session, b, "Cur", batch_year=2099)
    assert require_student(session, _acct(session, cur, "c@example.com")).id == cur.id


def test_require_path_writer_blocks_pending(session):
    b = make_branch(session)
    p = make_person(session, b, "Cur", batch_year=2099)
    a = _acct(session, p)
    assert require_path_writer(session, a).id == p.id
    session.add(
        ClaimRequest(
            person_id=p.id, account_id=a.id, send_mode=LinkSendMode.shared,
            usn_matched=True, email_matched=False, status=ClaimStatus.pending,
        )
    )
    session.flush()
    with pytest.raises(PathError) as e:
        require_path_writer(session, a)
    assert (e.value.status, e.value.detail) == (409, CLAIM_WAITING)
