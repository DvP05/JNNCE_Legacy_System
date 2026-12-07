from datetime import date

from app.entities import resolve_entity
from app.models import Branch, EntityKind, Event, EventKind, Person, PersonOrigin, Visibility
from app.seed import seed_demo
from app.twins.evaluate import TwinsEval, evaluate_twins


def _unique_people(session, n=6):
    b = Branch(code="CSE", name="CSE")
    session.add(b)
    session.flush()
    for i in range(n):
        p = Person(
            branch_id=b.id, display_name=f"P{i}", batch_year=2022,
            visibility=Visibility.public_campus, origin=PersonOrigin.seed,
        )
        session.add(p)
        session.flush()
        c = resolve_entity(session, EntityKind.course, f"Unique Course {i}")
        session.add(Event(person_id=p.id, kind=EventKind.course, entity_id=c.id, semester=3))
        r = resolve_entity(session, EntityKind.role, f"Unique Role {i}")
        session.add(
            Event(person_id=p.id, kind=EventKind.job, entity_id=r.id, start_date=date(2022, 8, 1))
        )
    session.flush()


def test_eval_never_self_matches(session):
    _unique_people(session)
    res = evaluate_twins(session, "CSE", 6)
    assert res.n == 6
    assert res.hit_rate == 0.0


def test_eval_beats_baseline_on_seed(session):
    seed_demo(session, n_people=120, seed=42)
    res = evaluate_twins(session, "CSE", 6)
    assert res.n >= 60
    assert res.hit_rate > res.baseline_rate


def test_eval_rates_bounded(session):
    seed_demo(session, n_people=120, seed=42)
    res = evaluate_twins(session, "CSE", 6)
    assert isinstance(res, TwinsEval)
    assert 0.0 <= res.hit_rate <= 1.0
    assert 0.0 <= res.baseline_rate <= 1.0


def test_eval_empty_branch(session):
    session.add(Branch(code="CSE", name="CSE"))
    session.flush()
    res = evaluate_twins(session, "CSE", 6)
    assert (res.n, res.hit_rate, res.baseline_rate) == (0, 0.0, 0.0)
