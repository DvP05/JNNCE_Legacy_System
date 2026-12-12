from datetime import date

from app.entities import resolve_entity
from app.growth.alumni import (
    current_semester,
    first_outcome,
    first_outcome_label,
    is_alumnus,
)
from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    EntityKind,
    Event,
    EventKind,
    LetterStatus,
    LinkSendMode,
    Person,
    PersonOrigin,
    TimeCapsuleLetter,
)
from tests.test_pathway_service import make_branch, make_person

TODAY = date(2026, 12, 10)


def test_current_semester_boundaries():
    assert current_semester(2027, date(2026, 12, 10)) == 7
    assert current_semester(2027, date(2026, 7, 31)) == 6
    assert current_semester(2027, date(2026, 8, 1)) == 7  # monotonic across Jul->Aug
    assert current_semester(2026, date(2026, 3, 1)) == 8
    assert current_semester(2028, date(2026, 12, 1)) == 5
    assert current_semester(2029, date(2026, 8, 20)) == 3
    assert current_semester(2031, date(2026, 12, 1)) == 1  # clamp
    assert current_semester(2020, date(2026, 12, 1)) == 8  # clamp


def test_current_semester_never_decreases_over_a_year():
    sems = [current_semester(2027, date(2026, m, 15)) for m in range(1, 13)]
    sems += [current_semester(2027, date(2027, m, 15)) for m in range(1, 13)]
    assert sems == sorted(sems)


def _ev(session, p, kind, role=None, company=None, program=None, start=None, end=None, sem=None):
    ent = org = None
    if kind == EventKind.job:
        ent = resolve_entity(session, EntityKind.role, role)
        org = resolve_entity(session, EntityKind.company, company) if company else None
    elif kind == EventKind.higher_study:
        ent = resolve_entity(session, EntityKind.program, program)
    ev = Event(person_id=p.id, kind=kind, entity_id=ent.id if ent else None,
               org_entity_id=org.id if org else None, start_date=start, end_date=end,
               semester=sem)
    session.add(ev)
    session.flush()
    return ev


def test_first_outcome_earliest_any_kind(session):
    b = make_branch(session)
    p = make_person(session, b, "A", batch_year=2023)
    _ev(session, p, EventKind.job, "SDE", "Acme", start=date(2023, 7, 1))
    hs = _ev(session, p, EventKind.higher_study, program="MS CS", start=date(2021, 8, 1))
    assert first_outcome(session, p.id).id == hs.id
    assert first_outcome_label(session, hs) == {
        "kind": "higher_study", "role_key": None, "role_name": None,
        "company_name": None, "program_name": "MS CS",
    }


def test_first_outcome_none_without_outcome(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    session.add(Event(person_id=p.id, kind=EventKind.honor,
                      entity_id=resolve_entity(session, EntityKind.honor_type, "Rank").id,
                      start_date=date(2018, 1, 1)))
    session.flush()
    assert first_outcome(session, p.id) is None


def test_first_outcome_nulls_last_then_semester_then_id(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    _ev(session, p, EventKind.job, "R0", start=None, end=None, sem=None)  # all null: last
    j_end = _ev(session, p, EventKind.job, "R1", start=None, end=date(2022, 5, 1))
    assert first_outcome(session, p.id).id == j_end.id  # coalesce(start,end) used
    j_start = _ev(session, p, EventKind.job, "R2", start=date(2022, 1, 1))
    assert first_outcome(session, p.id).id == j_start.id

    q = make_person(session, b, "Q")
    a = _ev(session, q, EventKind.job, "R3", start=date(2022, 1, 1), sem=None)
    c = _ev(session, q, EventKind.job, "R4", start=date(2022, 1, 1), sem=7)
    d = _ev(session, q, EventKind.job, "R5", start=date(2022, 1, 1), sem=6)
    assert first_outcome(session, q.id).id == d.id  # semester asc, nulls last
    e = _ev(session, q, EventKind.job, "R6", start=date(2022, 1, 1), sem=6)
    assert first_outcome(session, q.id).id == d.id  # then lowest id
    assert a.id < c.id < d.id < e.id


def test_first_outcome_label_job(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    ev = _ev(session, p, EventKind.job, "Software Engineer", "Acme", start=date(2022, 1, 1))
    lab = first_outcome_label(session, ev)
    assert lab["kind"] == "job" and lab["role_name"] == "Software Engineer"
    assert lab["company_name"] == "Acme" and lab["program_name"] is None
    assert lab["role_key"] == resolve_entity(session, EntityKind.role, "Software Engineer").key
    oo = Event(person_id=p.id, kind=EventKind.other_outcome)
    session.add(oo)
    session.flush()
    assert first_outcome_label(session, oo) == {
        "kind": "other_outcome", "role_key": None, "role_name": None,
        "company_name": None, "program_name": None,
    }


def _acct(session, p, email="a@example.com"):
    session.add(Account(email=email, person_id=p.id))
    session.flush()


def test_is_alumnus_rules(session):
    b = make_branch(session)
    other = Branch(code="ECE", name="ECE")
    session.add(other)
    session.flush()

    ok = make_person(session, b, "Ok", batch_year=2025)
    ok.claimed = True
    _acct(session, ok)
    assert is_alumnus(session, ok, TODAY)

    # default today uses the current UTC year
    assert is_alumnus(session, ok)

    no_acct = make_person(session, b, "NoAcct", batch_year=2025)
    no_acct.claimed = True
    assert not is_alumnus(session, no_acct, TODAY)

    unclaimed = make_person(session, b, "Unclaimed", batch_year=2025)  # seed origin, unclaimed
    _acct(session, unclaimed, "u@example.com")
    assert not is_alumnus(session, unclaimed, TODAY)

    selfs = make_person(session, b, "Self", batch_year=2025)
    selfs.origin = PersonOrigin.self_service
    _acct(session, selfs, "s@example.com")
    assert is_alumnus(session, selfs, TODAY)

    student = make_person(session, b, "Stu", batch_year=2026)  # this year: not yet
    student.claimed = True
    _acct(session, student, "st@example.com")
    assert not is_alumnus(session, student, TODAY)
    assert is_alumnus(session, student, date(2027, 1, 5))

    ece = make_person(session, other, "Ece", batch_year=2020)
    ece.claimed = True
    _acct(session, ece, "e@example.com")
    assert not is_alumnus(session, ece, TODAY)


def test_is_alumnus_claim_pending(session):
    b = make_branch(session)
    p = make_person(session, b, "Pend", batch_year=2020)
    p.claimed = True
    acct = Account(email="p@example.com", person_id=p.id)
    session.add(acct)
    session.flush()
    assert is_alumnus(session, p, TODAY)
    session.add(ClaimRequest(person_id=p.id, account_id=acct.id, send_mode=LinkSendMode.shared,
                             usn_matched=True, email_matched=False,
                             status=ClaimStatus.pending))
    session.flush()
    assert not is_alumnus(session, p, TODAY)


def test_person_card_defaults_and_letter_model(session):
    b = make_branch(session)
    p = make_person(session, b, "A")
    role = resolve_entity(session, EntityKind.role, "SDE")
    session.commit()
    assert p.card_enabled is True and p.card_slug is None
    let = TimeCapsuleLetter(author_person_id=p.id, role_entity_id=role.id,
                            open_semester=5, body="hi")
    session.add(let)
    session.commit()
    assert let.status == LetterStatus.pending and let.created_at is not None
    assert let.decided_at is None and let.decided_by_account_id is None


def test_letter_semester_check(session):
    import pytest
    from sqlalchemy.exc import IntegrityError

    b = make_branch(session)
    p = make_person(session, b, "A")
    role = resolve_entity(session, EntityKind.role, "SDE")
    session.commit()
    session.add(TimeCapsuleLetter(author_person_id=p.id, role_entity_id=role.id,
                                  open_semester=9, body="x"))
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()


def test_card_slug_unique(session):
    import pytest
    from sqlalchemy.exc import IntegrityError

    b = make_branch(session)
    p = make_person(session, b, "A")
    q = make_person(session, b, "B")
    p.card_slug = q.card_slug = "abc"
    with pytest.raises(IntegrityError):
        session.flush()
    session.rollback()
