"""Legacy Cards: a shareable page an alumnus chooses to publish. Never shows more than that."""

import secrets
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE, PILOT_BRANCH_SHORT
from app.config import settings
from app.growth.alumni import first_outcome, first_outcome_label, is_alumnus
from app.growth.schemas import CardOut, MyCardOut
from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    EventKind,
    Person,
    StudentTarget,
    Visibility,
)
from app.path.students import PathError, path_person
from app.privacy import counted_person
from app.profile.service import CLAIM_WAITING, claim_pending

K_MIN = 5
NOT_PUBLIC = "Cards are for alumni who show their profile publicly."
NO_OUTCOME = "Add your first job or higher studies to your timeline to get a card."
NOT_ALUMNUS = "Cards are for alumni."
NOT_COUNTED = "Your profile needs to be confirmed by the department before you can get a card."


def _reason(session: Session, person: Person):
    """(reason, first outcome event); reason None means eligible (ignoring the on/off switch)."""
    if not is_alumnus(session, person):
        return NOT_ALUMNUS, None
    if session.scalar(select(Person.id).where(Person.id == person.id, counted_person())) is None:
        return NOT_COUNTED, None
    if person.visibility != Visibility.public_campus:
        return NOT_PUBLIC, None
    ev = first_outcome(session, person.id)
    if ev is None:
        return NO_OUTCOME, None
    return None, ev


def _juniors(session: Session, role_key: str | None, role_entity_id: int | None) -> int | None:
    if role_entity_id is None:
        return None
    year = datetime.now(UTC).year
    pending = select(ClaimRequest.id).where(
        ClaimRequest.person_id == Person.id, ClaimRequest.status == ClaimStatus.pending
    )
    n = session.scalar(
        select(func.count())
        .select_from(StudentTarget)
        .join(Person, Person.id == StudentTarget.person_id)
        .join(Branch, Branch.id == Person.branch_id)
        .where(
            Branch.code == PILOT_BRANCH_CODE,
            StudentTarget.role_entity_id == role_entity_id,
            Person.batch_year >= year,
            ~pending.exists(),
        )
    )
    return n if n is not None and n >= K_MIN else None


def _build(session: Session, person: Person, ev) -> CardOut:
    lab = first_outcome_label(session, ev)
    juniors = None
    if ev.kind == EventKind.job:
        juniors = _juniors(session, lab["role_key"], ev.entity_id)
    return CardOut(
        display_name=person.display_name,
        batch_year=person.batch_year,
        branch_short=PILOT_BRANCH_SHORT,
        outcome_kind=lab["kind"],
        role_name=lab["role_name"],
        company_name=lab["company_name"],
        program_name=lab["program_name"],
        juniors=juniors,
        slug=person.card_slug or "",
    )


def public_card(session: Session, slug: str) -> CardOut:
    person = session.scalar(select(Person).where(Person.card_slug == slug))
    if person is None or not person.card_enabled:
        raise LookupError(slug)
    reason, ev = _reason(session, person)
    if reason is not None:
        raise LookupError(slug)
    return _build(session, person, ev)


def _issue_slug(session: Session, person: Person) -> None:
    for _ in range(10):
        slug = secrets.token_urlsafe(9)[:10]
        try:
            with session.begin_nested():
                person.card_slug = slug
                session.flush()
            return
        except IntegrityError:
            continue
    raise RuntimeError("could not issue a card slug")


def _view(session: Session, person: Person) -> MyCardOut:
    reason, ev = _reason(session, person)
    if reason is not None:
        return MyCardOut(eligible=False, enabled=person.card_enabled, reason=reason)
    if not person.card_enabled:
        return MyCardOut(eligible=True, enabled=False)
    if person.card_slug is None:
        _issue_slug(session, person)
    return MyCardOut(
        eligible=True,
        enabled=True,
        url=f"{settings.public_base_url}/card/{person.card_slug}",
        card=_build(session, person, ev),
    )


def my_card(session: Session, account: Account) -> MyCardOut:
    return _view(session, path_person(session, account))


def set_card_enabled(session: Session, account: Account, enabled: bool) -> MyCardOut:
    person = path_person(session, account)
    if claim_pending(session, person.id):
        raise PathError(409, CLAIM_WAITING)
    if not is_alumnus(session, person):
        raise PathError(422, NOT_ALUMNUS)
    if enabled and not person.card_enabled:
        person.card_enabled = True
        person.card_slug = None  # a re-enabled card is a new link
    elif not enabled:
        person.card_enabled = False
        person.card_slug = None  # the old link goes dark for good
    session.flush()
    return _view(session, person)
