from datetime import datetime, timezone

import pytest

from app.models import Person, PersonOrigin, Vouch, Visibility
from app.pathway.service import list_roles, role_pathway
from app.twins.evaluate import evaluate_twins
from app.twins.schemas import TwinQuery
from app.twins.service import path_twins
from tests.test_pathway_service import add_course, add_job, make_branch, make_person

BODY = {
    "display_name": "Fake",
    "batch_year": 2022,
    "branch_code": "CSE",
    "visibility": "public_campus",
    "consent_profile_storage": True,
    "confirm_adult": True,
    "consent_public_listing": True,
}
ROLE = "Data Analyst"
COURSE = "Quantum Basket Weaving"


def _members(make_member_client, session, n, prefix="fake"):
    """n API-created (self_service) members with the role + course; returns Persons."""
    people = []
    for i in range(n):
        c = make_member_client(f"{prefix}{i}@example.com")
        r = c.post("/api/me/profile", json={**BODY, "display_name": f"{prefix.title()} {i}"})
        assert r.status_code == 201
        p = session.get(Person, r.json()["id"])
        assert p.origin == PersonOrigin.self_service
        add_job(session, p, role=ROLE)
        add_course(session, p, COURSE)
        people.append(p)
    session.commit()
    return people


def _twins(session):
    return path_twins(session, TwinQuery(branch_code="CSE", semester=4, items=[COURSE]))


def _seed_one(session, vis):
    b = make_branch(session)
    s = make_person(session, b, "Seed One", vis)
    add_job(session, s, role=ROLE)
    add_course(session, s, COURSE)
    session.commit()
    return b, s


def test_fake_accounts_do_not_reach_k(session, make_member_client):
    _, seed = _seed_one(session, Visibility.aggregate_only)
    fakes = _members(make_member_client, session, 4)

    # roles list: 1 counted, no counted public holder -> not listed; pathway 404
    assert ROLE not in {r.name for r in list_roles(session, "CSE")}
    with pytest.raises(LookupError):
        role_pathway(session, "CSE", "data-analyst")

    # twins: no fake card, distribution counts only the seed person
    res = _twins(session)
    assert res.twins == []
    assert res.suppressed is True  # 1 counted person in the window, not 5
    assert res.neighbourhood is None and res.outcome_distribution is None

    # a counted public holder makes the role visible, but the fakes still add nothing
    seed.visibility = Visibility.public_campus
    session.commit()
    roles = {r.name: r.people for r in list_roles(session, "CSE")}
    assert roles[ROLE] is None
    p = role_pathway(session, "CSE", "data-analyst")
    assert p.suppressed is True and p.cohort_size is None
    assert p.courses == [] and p.seniors == []
    res = _twins(session)
    assert {t.person_id for t in res.twins} == {seed.id}
    assert res.suppressed is True and res.outcome_distribution is None
    blob = res.model_dump_json()
    for f in fakes:
        assert f.display_name not in blob


def test_staff_verified_counts(session, make_member_client):
    _seed_one(session, Visibility.public_campus)
    fakes = _members(make_member_client, session, 4)
    for f in fakes:
        f.verified_at = datetime.now(timezone.utc)
    session.commit()
    roles = {r.name: r.people for r in list_roles(session, "CSE")}
    assert roles[ROLE] == 5
    p = role_pathway(session, "CSE", "data-analyst")
    assert p.cohort_size == 5
    assert [c.name for c in p.courses] == [COURSE]
    res = _twins(session)
    assert res.neighbourhood == 5 and res.outcome_distribution == {ROLE: 5}


def _vouch(session, voucher, vouchee, withdrawn=False):
    v = Vouch(voucher_person_id=voucher.id, vouchee_person_id=vouchee.id,
              withdrawn_at=datetime.now(timezone.utc) if withdrawn else None)
    session.add(v)
    session.commit()
    return v


def _cards(session):
    return {t.person_id for t in _twins(session).twins}


def test_vouch_by_seed_counts(session, make_member_client):
    _, seed = _seed_one(session, Visibility.public_campus)
    (b,) = _members(make_member_client, session, 1)
    assert _cards(session) == {seed.id}
    _vouch(session, seed, b)
    assert _cards(session) == {seed.id, b.id}


def test_vouch_by_uncounted_does_not_count(session, make_member_client):
    _, seed = _seed_one(session, Visibility.public_campus)
    a, b = _members(make_member_client, session, 2)
    _vouch(session, a, b)
    assert _cards(session) == {seed.id}


def test_withdrawn_vouch_uncounts(session, make_member_client):
    _, seed = _seed_one(session, Visibility.public_campus)
    (b,) = _members(make_member_client, session, 1)
    v = _vouch(session, seed, b)
    assert _cards(session) == {seed.id, b.id}
    v.withdrawn_at = datetime.now(timezone.utc)
    session.commit()
    assert _cards(session) == {seed.id}


def test_eval_ignores_uncounted(session, make_member_client):
    _seed_one(session, Visibility.public_campus)
    before = evaluate_twins(session, "CSE", 6).n
    _members(make_member_client, session, 3)
    assert evaluate_twins(session, "CSE", 6).n == before == 1


def test_own_profile_still_editable_when_uncounted(session, make_member_client):
    _seed_one(session, Visibility.public_campus)
    c = make_member_client("solo@example.com")
    assert c.post("/api/me/profile", json=BODY).status_code == 201
    assert c.get("/api/me").json()["person"] is not None
    assert c.patch("/api/me/profile", json={"display_name": "Renamed"}).status_code == 200
    assert c.post(
        "/api/me/events", json={"kind": "course", "name": COURSE, "semester": 3}
    ).status_code == 201
    ex = c.get("/api/me/export")
    assert ex.status_code == 200 and ex.json()["person"]["display_name"] == "Renamed"
