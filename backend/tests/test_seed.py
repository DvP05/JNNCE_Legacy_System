from collections import Counter

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import (
    Channel,
    Entity,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    OUTCOME_KINDS,
    Person,
)
from app.seed import seed_demo

ROLES = {
    "software-engineer",
    "data-analyst",
    "ml-engineer",
    "cybersecurity-analyst",
    "product-analyst",
    "embedded-engineer",
}


def _snapshot(session: Session) -> list[tuple]:
    rows = []
    for p in session.scalars(select(Person).order_by(Person.id)):
        keys = session.scalars(
            select(Entity.key)
            .join(Event, Event.entity_id == Entity.id)
            .where(Event.person_id == p.id)
        ).all()
        rows.append((p.display_name, p.batch_year, sorted(keys)))
    return rows


def _outcomes(session: Session) -> list[Event]:
    return list(
        session.scalars(select(Event).where(Event.kind.in_(list(OUTCOME_KINDS))))
    )


def test_seed_is_deterministic(session: Session):
    seed_demo(session, seed=42)
    first = _snapshot(session)
    assert len(first) == 120
    session.rollback()
    from sqlalchemy import text

    session.execute(text("TRUNCATE person, event, event_skill, entity, branch RESTART IDENTITY CASCADE"))
    seed_demo(session, seed=42)
    assert _snapshot(session) == first


def test_seed_has_honest_outcomes(session: Session):
    seed_demo(session)
    grads = list(session.scalars(select(Person).where(Person.batch_year <= 2025)))
    outs = _outcomes(session)
    by_person: dict[int, list[Event]] = {}
    for e in outs:
        by_person.setdefault(e.person_id, []).append(e)
    assert all(p.id in by_person for p in grads)
    non_job = sum(
        1 for p in grads if any(e.kind != EventKind.job for e in by_person[p.id])
    )
    assert non_job / len(grads) >= 0.20
    # batch 2026 has no outcomes
    young = {p.id for p in session.scalars(select(Person).where(Person.batch_year > 2025))}
    assert not young & set(by_person)
    assert all(e.start_date is not None for e in outs)


def test_seed_every_role_has_cohort_at_least_k(session: Session):
    seed_demo(session)
    rows = session.execute(
        select(Entity.key, Event.person_id)
        .join(Event, Event.entity_id == Entity.id)
        .where(Event.kind == EventKind.job, Entity.kind == EntityKind.role)
    ).all()
    people: dict[str, set[int]] = {}
    for key, pid in rows:
        people.setdefault(key, set()).add(pid)
    assert set(people) == ROLES
    assert all(len(v) >= 5 for v in people.values())


def test_seed_semesters_valid(session: Session):
    seed_demo(session)
    sems = session.scalars(select(Event.semester).where(Event.semester.is_not(None))).all()
    assert sems and all(1 <= s <= 8 for s in sems)


def test_seed_ppo_matches_internship(session: Session):
    seed_demo(session)
    ppos = list(session.scalars(select(Event).where(Event.channel == Channel.ppo)))
    assert len(ppos) >= 5
    for job in ppos:
        orgs = set(
            session.scalars(
                select(Event.org_entity_id).where(
                    Event.person_id == job.person_id, Event.kind == EventKind.internship
                )
            )
        )
        assert job.org_entity_id in orgs


def test_seed_supports_semester5_twins_demo(session: Session):
    seed_demo(session)
    names = {
        (e.kind, e.name) for e in session.scalars(select(Entity))
    }
    assert (EntityKind.course, "DBMS") in names
    assert (EntityKind.course, "Machine Learning") in names
    assert (EntityKind.skill, "Python") in names
    hits = session.scalars(
        select(Person.id)
        .join(Event, Event.person_id == Person.id)
        .join(Entity, Entity.id == Event.entity_id)
        .where(
            Person.batch_year <= 2025,
            Event.kind == EventKind.course,
            Event.semester <= 5,
            Entity.name.in_(["DBMS", "Machine Learning"]),
        )
    ).all()
    py = set(
        session.scalars(
            select(Event.person_id)
            .join(EventSkill, EventSkill.event_id == Event.id)
            .join(Entity, Entity.id == EventSkill.entity_id)
            .where(Event.kind == EventKind.project, Event.semester <= 5, Entity.name == "Python")
        )
    )
    assert len(set(hits) & py) >= 8


def test_seed_mix_shapes(session: Session):
    seed_demo(session)
    assert len(list(session.scalars(select(Entity).where(Entity.kind == EntityKind.course)))) >= 20
    segs = {e.segment for e in session.scalars(select(Entity).where(Entity.kind == EntityKind.company))}
    assert len(segs) == 6 and None not in segs
    vis = Counter(p.visibility for p in session.scalars(select(Person)))
    assert 0.2 <= vis["aggregate_only"] / 120 <= 0.4


def test_seed_semester_dates_monotonic(session: Session):
    seed_demo(session)
    people = {p.id: p for p in session.scalars(select(Person))}
    by_person: dict[int, list[Event]] = {}
    for e in session.scalars(
        select(Event).where(Event.semester.is_not(None), Event.start_date.is_not(None))
    ):
        by_person.setdefault(e.person_id, []).append(e)
    for evs in by_person.values():
        for a in evs:
            for b in evs:
                if a.semester < b.semester:
                    assert a.start_date < b.start_date
    sem8 = [
        e for e in session.scalars(
            select(Event).where(Event.kind == EventKind.project, Event.semester == 8)
        )
    ]
    assert sem8
    for e in sem8:
        assert (e.start_date.year, e.start_date.month) == (people[e.person_id].batch_year, 1)


def test_seed_internship_entity_is_not_a_role(session: Session):
    seed_demo(session)
    kinds = set(
        session.scalars(
            select(Entity.kind)
            .join(Event, Event.entity_id == Entity.id)
            .where(Event.kind == EventKind.internship)
        )
    )
    assert kinds == {EntityKind.company}
