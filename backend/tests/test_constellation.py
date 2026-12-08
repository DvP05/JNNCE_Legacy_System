import json

from app.entities import resolve_entity
from app.explore import constellation as con
from app.explore.constellation import build_constellation, constellation_for_branch
from app.models import (
    EntityKind, Event, EventKind, EventSkill, Person, PersonOrigin, Visibility,
)
from app.seed import seed_demo
from tests.test_pathway_service import add_course, add_job, make_branch, make_person


def _meta(n):
    return {i: ("skill", f"s{i:03d}", f"Skill {i:03d}") for i in range(n)}


def _ids(nodes):
    return {n.id for n in nodes}


# ---- pure ----
def test_edge_of_four_withheld_and_counted():
    person_sets = {p: {1, 2} for p in range(5)}
    person_sets.update({p: {1, 3} for p in range(5, 9)})  # 1-3 shared by 4
    person_sets.update({p: {3} for p in range(9, 14)})  # make 3 a node (9 people)
    person_sets.update({p: {1} for p in range(14, 16)})
    for p in range(5):
        person_sets[p].add(2)
    nodes, edges, hidden = build_constellation(person_sets, _meta(4), 5)
    pairs = {(e.source, e.target): e.people for e in edges}
    assert pairs == {("skill:s001", "skill:s002"): 5}
    assert hidden >= 1


def test_node_below_k_absent_and_no_edges_to_it():
    person_sets = {p: {1, 2} for p in range(5)}
    person_sets.update({p: {2, 3} for p in range(5, 9)})  # entity 3: 4 people
    nodes, edges, hidden = build_constellation(person_sets, _meta(4), 5)
    assert "skill:s003" not in _ids(nodes)
    assert all("skill:s003" not in (e.source, e.target) for e in edges)
    # pairs involving dropped (sub-K) nodes are not counted as hidden edges
    assert hidden == 0


def test_caps_respected_and_hidden_only_among_kept():
    # 200 entities each held by 6 people, plus every person holds many -> dense graph
    meta = _meta(200)
    person_sets = {}
    for p in range(6):
        person_sets[p] = set(range(200))
    nodes, edges, hidden = build_constellation(person_sets, meta, 5)
    assert len(nodes) == con.MAX_NODES == 120
    assert len(edges) == con.MAX_EDGES == 360
    # deterministic ordering: ties by name asc -> first 120 names
    assert _ids(nodes) == {f"skill:s{i:03d}" for i in range(120)}
    assert hidden == 0
    assert all(e.source < e.target for e in edges)


def test_deterministic():
    meta = _meta(30)
    person_sets = {p: set(range(p % 3, 30, 2)) for p in range(40)}
    a = build_constellation(person_sets, meta, 5)
    b = build_constellation(dict(reversed(list(person_sets.items()))), meta, 5)
    assert a == b


# ---- db ----
def _skill(session, person, name):
    ev = add_course(session, person, f"filler {person.id}")
    e = resolve_entity(session, EntityKind.skill, name)
    session.add(EventSkill(event_id=ev.id, entity_id=e.id))
    session.flush()


def test_uncounted_people_do_not_affect_counts(session):
    b = make_branch(session)
    for i in range(5):
        add_job(session, make_person(session, b, f"P{i}"), role="Data Analyst", company="Acme")
    for i in range(10):
        p = Person(
            branch_id=b.id, display_name=f"U{i}", batch_year=2022,
            visibility=Visibility.public_campus, origin=PersonOrigin.self_service,
        )
        session.add(p)
        session.flush()
        add_job(session, p, role="Data Analyst", company="Acme")
    session.commit()
    r = constellation_for_branch(session, "CSE", refresh=True)
    assert not r.suppressed
    assert {n.people for n in r.nodes} == {5}
    assert [e.people for e in r.edges] == [5]


def test_role_nodes_have_href_and_others_none(session):
    b = make_branch(session)
    for i in range(5):
        add_job(session, make_person(session, b, f"P{i}"), role="Data Analyst", company="Acme")
    session.commit()
    r = constellation_for_branch(session, "CSE", refresh=True)
    by = {n.id: n for n in r.nodes}
    role = [n for n in r.nodes if n.kind == "role"][0]
    assert role.href == f"/roles/{role.key}"
    assert role.id == f"role:{role.key}"
    assert all(n.href is None for n in r.nodes if n.kind != "role")
    assert any(n.kind == "company" for n in by.values())


def test_public_holder_role_not_a_node(session):
    b = make_branch(session)
    add_job(session, make_person(session, b, "Solo"), role="Rare Role")
    for i in range(5):
        add_job(session, make_person(session, b, f"P{i}"), role="Common")
    session.commit()
    r = constellation_for_branch(session, "CSE", refresh=True)
    assert "role:rare-role" not in _ids(r.nodes) and all(n.name != "Rare Role" for n in r.nodes)


def test_suppressed_small_population(session):
    b = make_branch(session)
    for i in range(4):
        add_job(session, make_person(session, b, f"P{i}"))
    session.commit()
    r = constellation_for_branch(session, "CSE", refresh=True)
    assert r.suppressed and r.nodes == [] and r.edges == [] and r.hidden_edges == 0


def test_cache_and_refresh(session):
    b = make_branch(session)
    for i in range(5):
        add_job(session, make_person(session, b, f"P{i}"))
    session.commit()
    first = constellation_for_branch(session, "CSE", refresh=True)
    add_job(session, make_person(session, b, "Late"))
    session.commit()
    assert constellation_for_branch(session, "CSE") is first
    assert constellation_for_branch(session, "CSE", refresh=True) is not first


def test_endpoint_no_person_names_and_404(session, client):
    seed_demo(session)
    session.commit()
    con._CACHE.clear()
    r = client.get("/api/branches/CSE/constellation")
    assert r.status_code == 200
    body = r.json()
    assert body["nodes"] and set(body) == {"branch_code", "nodes", "edges", "hidden_edges", "suppressed"}
    names = {p.display_name for p in session.query(Person).all()}
    text = json.dumps(body)
    assert not any(n in text for n in names)
    ids = {n["id"] for n in body["nodes"]}
    assert all(e["source"] in ids and e["target"] in ids and e["source"] < e["target"]
               for e in body["edges"])
    assert client.get("/api/branches/NOPE/constellation").status_code == 404
