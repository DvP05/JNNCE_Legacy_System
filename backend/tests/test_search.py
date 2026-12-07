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


def test_trigram_kannada_whole_word():
    w = "ಕನ್ನಡ"
    assert similarity(w, w) == 1.0
    assert trigrams(w) == {("  " + w + " ")[i : i + 3] for i in range(len(w) + 1)}
    assert "  " + w[0] in trigrams(w) and (w[-2:] + " ") in trigrams(w)


def test_sub_k_order_is_masked(session, client):
    b = make_branch(session)
    # "Role Alpha": 1 public + 1 aggregate (2 holders); "Role Delta": 1 public + 2 (3 holders)
    for name, extra in (("Role Alpha", 1), ("Role Delta", 2)):
        pub = make_person(session, b, f"pub {name}", Visibility.public_campus)
        add_job(session, pub, role=name)
        for i in range(extra):
            add_job(session, make_person(session, b, f"x{name}{i}", Visibility.aggregate_only), role=name)
    session.commit()
    r = client.get("/api/search", params={"q": "role", "branch_code": "CSE"}).json()
    assert [h["name"] for h in r] == ["Role Alpha", "Role Delta"]
    assert all(h["people"] is None for h in r)
    t = client.get("/api/branches/CSE/top-entities", params={"kind": "role"}).json()
    assert [h["name"] for h in t] == ["Role Alpha", "Role Delta"]


def test_same_person_via_two_sources_counts_once(session):
    b = make_branch(session)
    e = resolve_entity(session, EntityKind.skill, "Dupskill")
    for i in range(4):
        p = make_person(session, b, f"D{i}")
        ev = Event(person_id=p.id, kind=EventKind.course, entity_id=e.id, semester=3)
        session.add(ev)
        session.flush()
        session.add(EventSkill(event_id=ev.id, entity_id=e.id))
    session.commit()
    assert e.id not in set(session.scalars(safe_entities(b.id)))


def test_other_branch_holders_excluded(session):
    b = make_branch(session)
    other = make_branch(session, "ECE")
    e = resolve_entity(session, EntityKind.course, "Cross Branch")
    for br, n in ((b, 3), (other, 2)):
        for i in range(n):
            add_course(session, make_person(session, br, f"{br.code}{i}"), "Cross Branch")
    session.commit()
    assert e.id not in set(session.scalars(safe_entities(b.id)))


def test_uncounted_public_holder_does_not_make_role_safe(session):
    b = make_branch(session)
    p = Person(branch_id=b.id, display_name="Fake", batch_year=2022,
               visibility=Visibility.public_campus, origin=PersonOrigin.self_service)
    session.add(p)
    session.flush()
    add_job(session, p, role="Ghost Role")
    session.commit()
    e = resolve_entity(session, EntityKind.role, "Ghost Role")
    assert e.id not in set(session.scalars(safe_entities(b.id)))
