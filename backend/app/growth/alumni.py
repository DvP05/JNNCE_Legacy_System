"""Alumni helpers for Legacy Cards and Time-Capsule Letters."""

from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE
from app.models import (
    OUTCOME_KINDS,
    Account,
    Branch,
    Entity,
    Event,
    EventKind,
    Person,
    PersonOrigin,
)
from app.profile.service import claim_pending


def _today(today: date | None) -> date:
    return today or datetime.now(UTC).date()


def is_alumnus(session: Session, person: Person, today: date | None = None) -> bool:
    if not (person.claimed or person.origin == PersonOrigin.self_service):
        return False
    if person.batch_year >= _today(today).year:
        return False
    has_account = session.scalar(
        select(Account.id).where(Account.person_id == person.id)
    )
    if has_account is None:
        return False
    code = session.scalar(select(Branch.code).where(Branch.id == person.branch_id))
    if code != PILOT_BRANCH_CODE:
        return False
    return not claim_pending(session, person.id)


def current_semester(batch_year: int, today: date | None = None) -> int:
    t = _today(today)
    years_left = batch_year - t.year
    sem = 7 - 2 * (years_left - 1) if t.month >= 8 else 8 - 2 * years_left
    return max(1, min(8, sem))


def first_outcome(session: Session, person_id: int) -> Event | None:
    return session.scalars(
        select(Event)
        .where(Event.person_id == person_id, Event.kind.in_(OUTCOME_KINDS))
        .order_by(
            func.coalesce(Event.start_date, Event.end_date).asc().nulls_last(),
            Event.semester.asc().nulls_last(),
            Event.id.asc(),
        )
        .limit(1)
    ).first()


def first_outcome_label(session: Session, ev: Event) -> dict:
    out = {
        "kind": ev.kind.value,
        "role_key": None,
        "role_name": None,
        "company_name": None,
        "program_name": None,
    }
    if ev.kind == EventKind.job:
        role = session.get(Entity, ev.entity_id) if ev.entity_id else None
        if role:
            out["role_key"], out["role_name"] = role.key, role.name
        org = session.get(Entity, ev.org_entity_id) if ev.org_entity_id else None
        if org:
            out["company_name"] = org.name
    elif ev.kind == EventKind.higher_study:
        prog = session.get(Entity, ev.entity_id) if ev.entity_id else None
        if prog:
            out["program_name"] = prog.name
    return out
