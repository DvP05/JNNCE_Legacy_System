from datetime import UTC, datetime

import pytest
from sqlalchemy.exc import IntegrityError

from app.models import (
    Entity,
    EntityKind,
    ExplainerStatus,
    Person,
    PersonOrigin,
    RoleExplainer,
    Vouch,
)
from app.seed import seed_demo
from tests.test_pathway_service import make_branch, make_person
from tests.test_profile import BODY


def test_existing_people_are_seed(session):
    seed_demo(session, seed=42)
    session.commit()
    people = session.query(Person).all()
    assert people
    assert all(p.origin == "seed" for p in people)


def test_self_service_origin(member_client, session):
    make_branch(session)
    session.commit()
    r = member_client.post("/api/me/profile", json=BODY)
    assert r.status_code == 201
    p = session.get(Person, r.json()["id"])
    assert p.origin == "self_service"
    assert p.verified_at is None


def _two(session):
    b = make_branch(session)
    return make_person(session, b, "A"), make_person(session, b, "B")


def test_vouch_self_rejected(session):
    a, _ = _two(session)
    session.add(Vouch(voucher_person_id=a.id, vouchee_person_id=a.id))
    with pytest.raises(IntegrityError):
        session.flush()


def test_one_active_vouch_per_pair(session):
    a, b = _two(session)
    first = Vouch(voucher_person_id=a.id, vouchee_person_id=b.id)
    session.add(first)
    session.flush()
    session.add(Vouch(voucher_person_id=a.id, vouchee_person_id=b.id))
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()


def test_vouch_reusable_after_withdrawal(session):
    a, b = _two(session)
    first = Vouch(voucher_person_id=a.id, vouchee_person_id=b.id)
    session.add(first)
    session.flush()
    first.withdrawn_at = datetime.now(UTC)
    session.flush()
    session.add(Vouch(voucher_person_id=a.id, vouchee_person_id=b.id))
    session.flush()


def _role(session):
    e = Entity(kind=EntityKind.role, key="swe", name="SWE")
    session.add(e)
    session.flush()
    return e


def test_one_live_explainer_per_author_role(session):
    a, _ = _two(session)
    role = _role(session)
    body = "x" * 100
    first = RoleExplainer(author_person_id=a.id, role_entity_id=role.id, body=body)
    session.add(first)
    session.flush()
    assert first.status == ExplainerStatus.pending
    session.add(RoleExplainer(author_person_id=a.id, role_entity_id=role.id, body=body))
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()


def test_rejected_explainer_allows_new(session):
    a, _ = _two(session)
    role = _role(session)
    body = "x" * 100
    first = RoleExplainer(author_person_id=a.id, role_entity_id=role.id, body=body)
    session.add(first)
    session.flush()
    first.status = ExplainerStatus.rejected
    session.flush()
    session.add(RoleExplainer(author_person_id=a.id, role_entity_id=role.id, body=body))
    session.flush()
