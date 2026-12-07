import pytest

from app.models import EntityKind, Event, EventKind, EventSkill, Person, PersonOrigin, Visibility
from app.entities import resolve_entity
from app.privacy import safe_entities
from app.search.trigram import similarity, trigrams
from app.seed import seed_demo
from tests.test_counted import BODY
from tests.test_pathway_service import add_course, add_job, make_branch, make_person


def _courses(session, branch, name, n, start=0):
    ps = []
    for i in range(n):
        p = make_person(session, branch, f"P{start + i}")
        add_course(session, p, name)
        ps.append(p)
    session.commit()
    return ps


def _names(r):
    return [h["name"] for h in r.json()]


def test_trigram_values():
    assert trigrams("word") == {"  w", " wo", "wor", "ord", "rd "}
    assert similarity("word", "two words") == pytest.approx(4 / 11)
    assert similarity("Hello", "hello") == 1.0
    assert similarity("abc", "xyz") == 0.0
    assert similarity("", "") == 0.0
    assert similarity("a-b", "a b") == 1.0


def test_search_prefix_and_fuzzy(session, client):
    seed_demo(session)
    session.commit()
    r = client.get("/api/search", params={"q": "mach", "branch_code": "CSE"})
    assert r.status_code == 200
    assert r.json()[0]["name"] == "Machine Learning"
    assert r.json()[0]["kind"] == "course"
    r = client.get("/api/search", params={"q": "machne lerning", "branch_code": "CSE"})
    assert "Machine Learning" in _names(r)


def test_search_hides_small_vocabulary(session, client):
    b = make_branch(session)
    ps = _courses(session, b, "Zebra Studies", 3)
    q = {"q": "zebra", "branch_code": "CSE"}
    assert client.get("/api/search", params=q).json() == []
    _courses(session, b, "Zebra Studies", 2, start=10)
    hits = client.get("/api/search", params=q).json()
    assert [h["name"] for h in hits] == ["Zebra Studies"] and hits[0]["people"] == 5


def test_search_hides_uncounted_vocabulary(session, client, make_member_client):
    make_branch(session)
    for i in range(6):
        c = make_member_client(f"s{i}@example.com")
        r = c.post("/api/me/profile", json={**BODY, "display_name": f"S {i}"})
        p = session.get(Person, r.json()["id"])
        add_course(session, p, "Secret Club")
    session.commit()
    assert client.get("/api/search", params={"q": "secret", "branch_code": "CSE"}).json() == []


def test_search_role_with_public_holder(session, client):
    b = make_branch(session)
    a = make_person(session, b, "A", Visibility.public_campus)
    c = make_person(session, b, "B", Visibility.aggregate_only)
    d = make_person(session, b, "C", Visibility.aggregate_only)
    for p in (a, c):
        add_job(session, p, role="Quant Wizard")
    add_job(session, d, role="Hidden Role")
    session.commit()
    hits = client.get("/api/search", params={"q": "quant", "branch_code": "CSE"}).json()
    assert len(hits) == 1 and hits[0]["people"] is None
    assert hits[0]["href"] == "/roles/quant-wizard"
    assert client.get("/api/search", params={"q": "hidden", "branch_code": "CSE"}).json() == []


def test_search_kinds_filter_and_limit(session, client):
    seed_demo(session)
    session.commit()
    r = client.get("/api/search", params={"q": "software", "branch_code": "CSE", "kinds": "role"})
    assert r.status_code == 200 and r.json()
    assert {h["kind"] for h in r.json()} == {"role"}
    r = client.get("/api/search", params={"q": "data", "branch_code": "CSE", "limit": 2})
    assert 0 < len(r.json()) <= 2


def test_search_validation(session, client):
    make_branch(session)
    ok = {"branch_code": "CSE"}
    assert client.get("/api/search", params={"q": "", **ok}).status_code == 422
    assert client.get("/api/search", params={"q": "   ", **ok}).status_code == 422
    assert client.get("/api/search", params={"q": "x" * 61, **ok}).status_code == 422
    assert client.get("/api/search", params={"q": "x", "kinds": "bogus", **ok}).status_code == 422
    assert client.get("/api/search", params={"q": "x", "branch_code": "NOPE"}).status_code == 404


def test_safe_entities_counts_skills_and_orgs(session):
    b = make_branch(session)
    skill = resolve_entity(session, EntityKind.skill, "Rustlang")
    for i in range(5):
        p = make_person(session, b, f"S{i}")
        ev = add_job(session, p, role=f"Role {i}", company="Orgco")
        session.add(EventSkill(event_id=ev.id, entity_id=skill.id))
    session.commit()
    ids = set(session.scalars(safe_entities(b.id)))
    org = resolve_entity(session, EntityKind.company, "Orgco")
    assert skill.id in ids and org.id in ids


def test_top_entities(session, client):
    b = make_branch(session)
    _courses(session, b, "Big Course", 6)
    _courses(session, b, "Mid Course", 5, start=10)
    _courses(session, b, "Tiny Course", 2, start=20)
    r = client.get("/api/branches/CSE/top-entities", params={"kind": "course"})
    assert [h["name"] for h in r.json()] == ["Big Course", "Mid Course"]
    assert r.json()[0]["people"] == 6
    assert len(client.get("/api/branches/CSE/top-entities", params={"kind": "course", "limit": 1}).json()) == 1
    assert client.get("/api/branches/CSE/top-entities").status_code == 422
    assert client.get("/api/branches/CSE/top-entities", params={"kind": "honor_type"}).status_code == 422
    assert client.get("/api/branches/CSE/top-entities", params={"kind": "course", "limit": 51}).status_code == 422
    assert client.get("/api/branches/NOPE/top-entities", params={"kind": "course"}).status_code == 404
