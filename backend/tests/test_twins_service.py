from datetime import date

import pytest
from sqlalchemy.orm import Session

from app.config import settings
from app.entities import resolve_entity
from app.models import (
    Branch,
    EntityKind,
    Event,
    EventKind,
    Person,
    Visibility,
)
from app.twins.schemas import TwinQuery
from app.twins.service import latest_outcome_label, path_twins


def branch(session: Session, code: str = "CSE") -> Branch:
    b = Branch(code=code, name=code)
    session.add(b)
    session.flush()
    return b


def person(session, b, name, vis=Visibility.public_campus, batch=2022, graduated=True):
    p = Person(branch_id=b.id, display_name=name, batch_year=batch, visibility=vis)
    session.add(p)
    session.flush()
    if graduated:
        job(session, p, "Software Engineer")
    return p


def job(session, p, role, d=date(2022, 8, 1)):
    r = resolve_entity(session, EntityKind.role, role)
    ev = Event(person_id=p.id, kind=EventKind.job, entity_id=r.id, start_date=d)
    session.add(ev)
    session.flush()
    return ev


def course(session, p, name, sem, title=None):
    c = resolve_entity(session, EntityKind.course, name)
    ev = Event(person_id=p.id, kind=EventKind.course, entity_id=c.id, semester=sem, title=title)
    session.add(ev)
    session.flush()
    return ev


def q(items, semester=5, k=5, code="CSE"):
    return TwinQuery(branch_code=code, semester=semester, items=items, k=k)


def test_twins_rank_by_jaccard(session):
    b = branch(session)
    a = person(session, b, "Asha")
    for n in ("DBMS", "Machine Learning", "Python"):
        course(session, a, n, 4)
    o = person(session, b, "Other")
    course(session, o, "DBMS", 3)
    course(session, o, "Networks", 3)
    res = path_twins(session, q(["DBMS", "Machine Learning", "Python"]))
    assert res.twins[0].label == "Asha"
    assert res.twins[0].similarity == 1.0
    assert res.twins[1].similarity < 1.0


def test_twins_rare_item_outranks_common(session):
    b = branch(session)
    people = [person(session, b, f"P{i}") for i in range(6)]
    for p in people:
        course(session, p, "DBMS", 3)
    course(session, people[0], "Cryptography", 4)
    res = path_twins(session, q(["DBMS", "Cryptography"]))
    assert res.twins[0].label == "P0"
    for t in res.twins[1:]:
        assert 0 < t.similarity < res.twins[0].similarity


def test_twins_universal_item_positive_weight(session):
    b = branch(session)
    for i in range(3):
        course(session, person(session, b, f"P{i}"), "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    assert len(res.twins) == 3
    assert all(t.similarity == 1.0 for t in res.twins)


def test_twins_exclude_person(session):
    b = branch(session)
    a = person(session, b, "A")
    c = person(session, b, "C")
    course(session, a, "DBMS", 3)
    course(session, c, "DBMS", 3)
    res = path_twins(session, q(["DBMS"]), exclude_person_id=a.id)
    assert [t.label for t in res.twins] == ["C"]


def test_twins_ignore_future_semesters(session):
    b = branch(session)
    a = person(session, b, "Late")
    course(session, a, "DBMS", 7)
    res = path_twins(session, q(["DBMS"], semester=5))
    assert res.twins == []


def test_twins_next_steps_after_semester(session):
    b = branch(session)
    a = person(session, b, "A")
    course(session, a, "DBMS", 3)
    course(session, a, "Cloud", 7)
    course(session, a, "Compilers", 6, title="Compilers Lab")
    course(session, a, "Python", 5)
    res = path_twins(session, q(["DBMS"]))
    assert res.twins[0].next_steps == ["Compilers Lab", "Cloud"]


def test_twins_aggregate_only_anonymous(session):
    b = branch(session)
    a = person(session, b, "Secret Name", vis=Visibility.aggregate_only, batch=2021)
    course(session, a, "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    t = res.twins[0]
    assert t.person_id is None
    assert t.label.startswith("A ") and t.label == "A 2021 graduate"
    assert "Secret Name" not in res.model_dump_json()


def test_twins_distribution_suppressed_below_k(session):
    b = branch(session)
    for i in range(4):
        course(session, person(session, b, f"P{i}"), "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    assert len(res.twins) == 4
    assert res.suppressed is True
    assert res.outcome_distribution is None


def test_twins_distribution_when_enough(session):
    b = branch(session)
    for i in range(settings.k_min):
        course(session, person(session, b, f"P{i}"), "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    assert res.suppressed is False
    assert res.outcome_distribution == {"Software Engineer": settings.k_min}


def test_twins_unknown_items_reported(session):
    b = branch(session)
    course(session, person(session, b, "A"), "DBMS", 3)
    res = path_twins(session, q(["Quantum Basket Weaving", "DBMS", "dbms", "!!!"]))
    assert res.unknown_items == ["Quantum Basket Weaving", "!!!"]
    assert res.matched_items == ["DBMS"]


def test_twins_no_overlap_empty(session):
    b = branch(session)
    course(session, person(session, b, "A"), "DBMS", 3)
    res = path_twins(session, q(["Quantum Basket Weaving"]))
    assert res.twins == []
    assert res.suppressed is True
    assert res.outcome_distribution is None


def test_twins_exclude_ungraduated(session):
    b = branch(session)
    p = person(session, b, "Junior", batch=2026, graduated=False)
    course(session, p, "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    assert res.twins == []


def test_twins_unknown_branch(session):
    with pytest.raises(LookupError):
        path_twins(session, q(["DBMS"], code="XXX"))


def test_twins_does_not_create_entities(session):
    from sqlalchemy import func, select

    from app.models import Entity

    b = branch(session)
    course(session, person(session, b, "A"), "DBMS", 3)
    before = session.scalar(select(func.count()).select_from(Entity))
    path_twins(session, q(["Brand New Thing"]))
    assert session.scalar(select(func.count()).select_from(Entity)) == before


def test_latest_outcome_label(session):
    from app.models import EventKind as K

    b = branch(session)
    p = person(session, b, "A", graduated=False)
    assert latest_outcome_label(session, p.id) is None
    job(session, p, "Data Analyst", date(2022, 7, 1))
    prog = resolve_entity(session, EntityKind.program, "MS CS")
    session.add(Event(person_id=p.id, kind=K.higher_study, entity_id=prog.id,
                      start_date=date(2023, 8, 1)))
    session.flush()
    assert latest_outcome_label(session, p.id) == "Higher studies: MS CS"
    session.add(Event(person_id=p.id, kind=K.other_outcome, title="Still searching",
                      start_date=date(2024, 1, 1)))
    session.flush()
    assert latest_outcome_label(session, p.id) == "Still searching"


def test_twins_distribution_counts_aggregate_only(session):
    b = branch(session)
    for i in range(settings.k_min):
        vis = Visibility.aggregate_only if i == 0 else Visibility.public_campus
        course(session, person(session, b, f"P{i}", vis=vis), "DBMS", 3)
    res = path_twins(session, q(["DBMS"]))
    assert res.outcome_distribution == {"Software Engineer": settings.k_min}


def test_twins_shared_dedupes_same_name_across_kinds(session):
    b = branch(session)
    a = person(session, b, "A")
    course(session, a, "Machine Learning", 4)
    dom = resolve_entity(session, EntityKind.project_domain, "Machine Learning")
    session.add(Event(person_id=a.id, kind=EventKind.project, entity_id=dom.id, semester=4))
    session.flush()
    res = path_twins(session, q(["Machine Learning"]))
    assert res.twins[0].shared == ["Machine Learning"]


def test_twins_unparseable_unknown_items_deduped(session):
    b = branch(session)
    course(session, person(session, b, "A"), "DBMS", 3)
    res = path_twins(session, q(["!!!", "DBMS", "!!!"]))
    assert res.unknown_items == ["!!!"]


def test_twins_outcome_event_with_semester_not_in_snapshot(session):
    b = branch(session)
    p = person(session, b, "Leaky")
    prog = resolve_entity(session, EntityKind.program, "Zed University MS")
    session.add(Event(person_id=p.id, kind=EventKind.higher_study, entity_id=prog.id, semester=3))
    session.flush()
    res = path_twins(session, q(["Zed University MS"], semester=5))
    assert res.twins == []
