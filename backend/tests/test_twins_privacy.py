from datetime import date

from app.entities import resolve_entity
from app.models import Branch, EntityKind, Event, EventKind, Person, PersonOrigin, Visibility
from app.twins.schemas import TwinQuery
from app.twins.service import path_twins


def _branch(session):
    b = Branch(code="CSE", name="CSE")
    session.add(b)
    session.flush()
    return b


def _candidate(session, b, name, vis, label="Data Analyst"):
    p = Person(branch_id=b.id, display_name=name, batch_year=2022, visibility=vis,
               origin=PersonOrigin.seed)
    session.add(p)
    session.flush()
    role = resolve_entity(session, EntityKind.role, label)
    session.add(Event(person_id=p.id, kind=EventKind.job, entity_id=role.id,
                      start_date=date(2022, 8, 1)))
    c = resolve_entity(session, EntityKind.course, "DBMS")
    session.add(Event(person_id=p.id, kind=EventKind.course, entity_id=c.id, semester=3))
    session.flush()
    return p


def _q(k=5):
    return TwinQuery(branch_code="CSE", semester=5, items=["DBMS"], k=k)


def test_aggregate_only_never_a_card(session):
    b = _branch(session)
    pub = [_candidate(session, b, f"Pub{i}", Visibility.public_campus) for i in range(3)]
    agg = [_candidate(session, b, f"Hidden{i}", Visibility.aggregate_only) for i in range(3)]
    res = path_twins(session, _q())
    assert {t.person_id for t in res.twins} == {p.id for p in pub}
    blob = res.model_dump_json()
    for p in agg:
        assert p.display_name not in blob
        assert f'"person_id":{p.id}' not in blob


def test_distribution_counts_aggregate_people(session):
    b = _branch(session)
    for i in range(5):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    res = path_twins(session, _q())
    assert res.twins == []
    assert res.suppressed is False
    assert res.outcome_distribution == {"Data Analyst": 5}
    assert res.neighbourhood == 5


def test_distribution_uses_neighbourhood_not_cards(session):
    b = _branch(session)
    for i in range(25):
        _candidate(session, b, f"P{i}", Visibility.public_campus)
    res = path_twins(session, _q(k=5))
    assert len(res.twins) == 5
    assert res.neighbourhood == 20
    assert sum(res.outcome_distribution.values()) == 20


def test_distribution_suppressed_below_k_min(session):
    b = _branch(session)
    for i in range(4):
        _candidate(session, b, f"P{i}", Visibility.public_campus)
    res = path_twins(session, _q())
    assert res.outcome_distribution is None
    assert res.suppressed is True
    assert res.neighbourhood is None
    assert len(res.twins) == 4


def test_distribution_suppressed_when_hidden_remainder_small(session):
    b = _branch(session)
    for i in range(5):
        _candidate(session, b, f"P{i}", Visibility.public_campus)
    for i in range(2):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    res = path_twins(session, _q(k=5))
    assert len(res.twins) == 5
    assert res.suppressed is True
    assert res.outcome_distribution is None
    assert res.neighbourhood is None


def test_distribution_shown_when_hidden_remainder_large(session):
    b = _branch(session)
    for i in range(5):
        _candidate(session, b, f"P{i}", Visibility.public_campus)
    for i in range(5):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    res = path_twins(session, _q(k=5))
    assert len(res.twins) == 5
    assert res.suppressed is False
    assert sum(res.outcome_distribution.values()) == 10
    assert res.neighbourhood == 10


def test_distribution_unique_other_outcome_never_shown(session):
    b = _branch(session)
    for i in range(9):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    p = _candidate(session, b, "Solo", Visibility.aggregate_only)
    session.query(Event).filter(Event.person_id == p.id, Event.kind == EventKind.job).delete()
    session.add(Event(person_id=p.id, kind=EventKind.other_outcome,
                      title="Founder, Shetty Robotics", start_date=date(2023, 1, 1)))
    session.flush()
    res = path_twins(session, _q())
    assert res.neighbourhood == 10
    assert "Founder, Shetty Robotics" not in res.model_dump_json()
    assert res.outcome_distribution == {"Data Analyst": 9}


def test_distribution_other_paths_only_when_total_reaches_k(session):
    b = _branch(session)
    for i in range(5):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    # 5 people with distinct rare labels -> folded total 5 -> shown
    for i in range(5):
        _candidate(session, b, f"R{i}", Visibility.aggregate_only, label=f"Rare Role {i}")
    res = path_twins(session, _q())
    assert res.outcome_distribution == {"Data Analyst": 5, "Other paths": 5}
    assert "Rare Role" not in res.model_dump_json()


def test_distribution_other_paths_omitted_below_k(session):
    b = _branch(session)
    for i in range(6):
        _candidate(session, b, f"H{i}", Visibility.aggregate_only)
    for i in range(4):
        _candidate(session, b, f"R{i}", Visibility.aggregate_only, label=f"Rare Role {i}")
    res = path_twins(session, _q())
    assert res.outcome_distribution == {"Data Analyst": 6}
