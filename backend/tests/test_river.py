from datetime import date

from app.entities import resolve_entity
from app.explore.river import build_river
from app.models import (
    CompanySegment, EntityKind, Event, EventKind, Person, Visibility,
)
from app.seed import seed_demo
from tests.test_counted import BODY
from tests.test_pathway_service import add_job, make_branch, make_person

K = 5


def rows(n, a="P", b="S", c="R"):
    return [(a, b, c)] * n


def by_id(nodes):
    return {n.id: n.people for n in nodes}


# ---- pure ----
def test_fold_other_at_each_stage_and_drop_small_other():
    data = rows(5, "P1", "S1", "R1") + rows(3, "P2", "S1", "R1") + rows(2, "P3", "S1", "R1")
    nodes, links, hidden = build_river(data, K)
    # P2 (3) + P3 (2) fold into Other (5) at stage 1
    assert by_id(nodes)["1:Other"] == 5 and by_id(nodes)["1:P1"] == 5
    # a tiny Other (<K) is dropped with its people
    data = rows(5, "P1", "S1", "R1") + rows(3, "P2", "S1", "R1") + rows(1, "P3", "S1", "R1")
    nodes, links, hidden = build_river(data, K)
    assert "1:Other" not in by_id(nodes)
    assert by_id(nodes)["1:P1"] == 5 and sum(l.people for l in links if l.source.startswith("1:")) == 5
    data = rows(5, "P", "S1", "R1") + rows(2, "P", "S2", "R1") + rows(3, "P", "S3", "R1")
    assert by_id(build_river(data, K)[0])["2:Other"] == 5
    data = rows(5, "P", "S", "R1") + rows(2, "P", "S", "R2") + rows(3, "P", "S", "R3")
    assert by_id(build_river(data, K)[0])["3:Other"] == 5


def check_conservation(nodes, links):
    for n in nodes:
        if n.stage > 1:
            assert n.people == sum(l.people for l in links if l.target == n.id), n
        if n.stage < 3:
            assert n.people == sum(l.people for l in links if l.source == n.id), n
        assert n.people >= K


def test_link_of_four_coarsened_not_inferable():
    data = rows(6, "P1", "S1", "R1") + rows(6, "P2", "S2", "R1") + rows(4, "P1", "S2", "R1")
    nodes, links, hidden = build_river(data, K)
    assert all(l.people >= K for l in links)
    assert ("1:P1", "2:S2") not in {(l.source, l.target) for l in links}
    check_conservation(nodes, links)


def test_random_inputs_conserve_and_stay_k_safe():
    import random

    rng = random.Random(7)
    for _ in range(200):
        data = [
            (f"P{rng.randint(0, 5)}", f"S{rng.randint(0, 3)}", f"R{rng.randint(0, 5)}")
            for _ in range(rng.randint(0, 60))
        ]
        nodes, links, hidden = build_river(data, K)
        assert all(l.people >= K for l in links)
        check_conservation(nodes, links)


def test_fixpoint_cascade():
    # removing the 4-link people drops 2:S2->3:R2 below K, which cascades
    data = (rows(5, "P1", "S1", "R1") + rows(4, "P2", "S2", "R2") + rows(1, "P3", "S2", "R2")
            + rows(5, "P1", "S2", "R2"))
    nodes, links, hidden = build_river(data, K)
    check_conservation(nodes, links)
    assert all(l.people >= K for l in links)


def test_hidden_links_counts_withheld_links():
    # coarsening cannot rescue these ten people: S1/S0 and the stage-3 minorities
    # fold into Other, but two links stay below K and are withheld (not drawn)
    data = [
        ("P0", "S2", "R0"), ("P2", "S0", "R1"), ("P1", "S2", "R0"), ("P2", "S2", "R0"),
        ("P2", "S1", "R0"), ("P0", "S1", "R1"), ("P0", "S1", "R2"), ("P1", "S2", "R0"),
        ("P0", "S0", "R1"), ("P0", "S2", "R0"),
    ]
    nodes, links, hidden = build_river(data, K)
    assert hidden > 0
    assert hidden == 2
    assert {(l.source, l.target, l.people) for l in links} == {
        ("1:Other", "2:S2", 5), ("2:S2", "3:Other", 5),
    }
    check_conservation(nodes, links)


def test_coarsening_survives_where_removal_empties():
    # 6 stage-1 values x 3 people each: strict removal would empty everything,
    # folding the small values into Other keeps a river
    data = [(f"P{i % 6}", "S", "R") for i in range(18)]
    nodes, links, hidden = build_river(data, K)
    assert links and hidden == 0
    assert by_id(nodes)["1:Other"] == 18
    check_conservation(nodes, links)


def test_large_value_survives_small_folded():
    data = rows(6, "Big", "S", "R") + rows(3, "Tiny", "S", "R") + rows(3, "Tiny2", "S", "R")
    nodes, links, hidden = build_river(data, K)
    ids = by_id(nodes)
    assert ids["1:Big"] == 6 and ids["1:Other"] == 6
    assert "1:Tiny" not in ids and "1:Tiny2" not in ids
    check_conservation(nodes, links)


def test_role_key_only_on_roles():
    data = rows(5, "P", "S", "R") + rows(5, "P", "S", "Other paths")
    nodes, _, _ = build_river(data, K, {"R": "r-key"})
    keys = {n.label: n.role_key for n in nodes}
    assert keys["R"] == "r-key" and keys["Other paths"] is None and keys["P"] is None


def test_nodes_without_links_dropped():
    # every stage-2 value has 5 people, but each splits 3/2 over stage 3 -> after
    # folding, stage-3 R values fold into Other(5); stage 1 spread kills links
    data = [(f"P{i}", "S", "R") for i in range(5)]  # each P has 1 person -> Other(5)
    nodes, links, hidden = build_river(data, K)
    assert {n.id for n in nodes} == {"1:Other", "2:S", "3:R"}
    data = [("A", "S", "R")] * 5 + [("B", "T", "R")] * 5 + [("A", "T", "R")] * 1
    nodes, links, hidden = build_river(data, K)
    used = {l.source for l in links} | {l.target for l in links}
    assert {n.id for n in nodes} == used


def test_deterministic_ordering():
    data = rows(5, "B", "S", "R") + rows(7, "A", "S", "R") + rows(5, "C", "S", "R")
    n1, l1, _ = build_river(data, K)
    n2, l2, _ = build_river(list(reversed(data)), K)
    assert n1 == n2 and l1 == l2
    assert [n.id for n in n1 if n.stage == 1] == ["1:A", "1:B", "1:C"]
    assert [(l.source) for l in l1 if l.target == "2:S"] == ["1:A", "1:B", "1:C"]


# ---- API ----
def seed_river(session, n=6, vis=Visibility.public_campus, prefix="W", branch=None,
               project="Web Development", company="Infosys", role="Software Engineer"):
    b = branch or make_branch(session)
    ps = []
    for i in range(n):
        p = make_person(session, b, f"{prefix}{i}", vis)
        pe = resolve_entity(session, EntityKind.project_domain, project)
        session.add(Event(person_id=p.id, kind=EventKind.project, entity_id=pe.id, semester=4))
        c = resolve_entity(session, EntityKind.company, company)
        c.segment = CompanySegment.service
        session.add(Event(person_id=p.id, kind=EventKind.internship, entity_id=c.id,
                          org_entity_id=c.id, semester=6))
        add_job(session, p, role=role)
        ps.append(p)
    session.flush()
    return b, ps


def test_river_basic_api(session, client):
    seed_river(session)
    session.commit()
    j = client.get("/api/branches/CSE/river").json()
    assert j["suppressed"] is False and j["total_people"] == 6
    assert {n["id"] for n in j["nodes"]} == {
        "1:Web Development", "2:Service", "3:Software Engineer"}
    assert [l["people"] for l in j["links"]] == [6, 6]
    assert j["highlight_role_key"] is None


def test_river_seed(session, client):
    seed_demo(session)
    session.commit()
    j = client.get("/api/branches/CSE/river").json()
    assert not j["suppressed"] and len(j["links"]) >= 1
    assert all(l["people"] >= K for l in j["links"])
    assert j["total_people"] == sum(n["people"] for n in j["nodes"] if n["stage"] == 1)
    for n in j["nodes"]:
        if n["stage"] > 1:
            assert n["people"] == sum(l["people"] for l in j["links"] if l["target"] == n["id"])
        if n["stage"] < 3:
            assert n["people"] == sum(l["people"] for l in j["links"] if l["source"] == n["id"])
    assert sum(n["people"] for n in j["nodes"] if n["stage"] == 1) <= j["total_people"]


def test_uncounted_members_do_not_change(session, client, make_member_client):
    seed_river(session)
    session.commit()
    before = client.get("/api/branches/CSE/river").json()
    for i in range(6):
        c = make_member_client(f"u{i}@example.com")
        r = c.post("/api/me/profile", json={**BODY, "display_name": f"U {i}"})
        p = session.get(Person, r.json()["id"])
        add_job(session, p, role="Ghost Role")
    session.commit()
    assert client.get("/api/branches/CSE/river").json() == before


def test_aggregate_only_counted_but_never_named(session, client):
    seed_river(session, n=6, vis=Visibility.aggregate_only, prefix="Secretname")
    session.commit()
    r = client.get("/api/branches/CSE/river")
    assert r.json()["total_people"] == 6
    assert "Secretname" not in r.text


def _outcome_case(session, client, job_date, other_date):
    b, ps = seed_river(session, n=5)
    for p in ps:
        session.add(Event(person_id=p.id, kind=EventKind.other_outcome, title="Startup",
                          start_date=other_date))
        for e in session.query(Event).filter_by(person_id=p.id, kind=EventKind.job):
            e.start_date = job_date
    session.commit()
    j = client.get("/api/branches/CSE/river").json()
    return {n["label"] for n in j["nodes"] if n["stage"] == 3}


def test_earliest_outcome_job_first(session, client):
    got = _outcome_case(session, client, date(2024, 6, 1), date(2030, 1, 1))
    assert got == {"Software Engineer"}


def test_earliest_outcome_other_first(session, client):
    got = _outcome_case(session, client, date(2030, 1, 1), date(2024, 6, 1))
    assert got == {"Other paths"}


def test_earliest_outcome_null_date_last(session, client):
    got = _outcome_case(session, client, None, date(2024, 6, 1))
    assert got == {"Other paths"}


def test_company_without_segment_is_unlisted(session, client):
    b, ps = seed_river(session, n=5, company="Mystery Co")
    c = resolve_entity(session, EntityKind.company, "Mystery Co")
    c.segment = None
    session.commit()
    j = client.get("/api/branches/CSE/river").json()
    assert "2:Unlisted company" in {n["id"] for n in j["nodes"]}


def test_unknown_role_and_branch_404(session, client):
    seed_river(session)
    session.commit()
    assert client.get("/api/branches/CSE/river", params={"role_key": "nope"}).status_code == 404
    assert client.get("/api/branches/XXX/river").status_code == 404
    ok = client.get("/api/branches/CSE/river", params={"role_key": "software-engineer"})
    assert ok.status_code == 200 and ok.json()["highlight_role_key"] == "software-engineer"


def test_small_branch_suppressed(session, client):
    seed_river(session, n=4)
    session.commit()
    j = client.get("/api/branches/CSE/river").json()
    assert j == {
        "branch_code": "CSE", "total_people": None, "nodes": [], "links": [],
        "hidden_links": 0, "suppressed": True, "highlight_role_key": None,
    }
