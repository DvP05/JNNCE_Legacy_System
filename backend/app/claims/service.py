from datetime import timedelta

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import links
from app.auth import tokens
from app.config import settings
from app.models import Account, Branch, Event, LinkPurpose, Person, PersonOrigin, Visibility
from app.profile import service as profile_service

CLAIM_TTL = timedelta(days=14)
BAD_LINK = "link invalid or expired"


class ClaimError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def _claimable(session: Session, person: Person) -> bool:
    if person.origin not in (PersonOrigin.seed, PersonOrigin.import_):
        return False
    return session.scalar(select(Account.id).where(Account.person_id == person.id)) is None


def issue_claim_link(session: Session, staff: Account, person_id: int) -> tuple[str, object]:
    person = session.get(Person, person_id)
    if person is None:
        raise ClaimError(404, "person not found")
    if not _claimable(session, person):
        raise ClaimError(422, "only unclaimed pre-loaded records can be claimed")
    raw = links.issue(session, LinkPurpose.claim, person.id, staff.id, CLAIM_TTL)
    return f"{settings.public_base_url}/claim#token={raw}", tokens.utcnow() + CLAIM_TTL


def _live_person(session: Session, raw: str) -> Person:
    link = links.peek(session, LinkPurpose.claim, raw)
    person = session.get(Person, link.person_id) if link else None
    if person is None or not _claimable(session, person):
        raise ClaimError(400, BAD_LINK)
    return person


def preview(session: Session, raw: str) -> dict:
    person = _live_person(session, raw)
    branch = session.get(Branch, person.branch_id)
    events = session.scalar(select(func.count()).select_from(Event).where(Event.person_id == person.id))
    return {
        "display_name": person.display_name,
        "batch_year": person.batch_year,
        "branch_code": branch.code if branch else "",
        "events": events or 0,
    }


def confirm(
    session: Session,
    account: Account,
    raw: str,
    visibility: Visibility,
    consent_public_listing: bool,
) -> Person:
    locked = session.scalar(select(Account).where(Account.id == account.id).with_for_update())
    session.refresh(locked)
    link = links.peek(session, LinkPurpose.claim, raw)
    if link is None:
        raise ClaimError(400, BAD_LINK)
    # serialise concurrent claims of one person (two links, two accounts)
    session.scalar(select(Person).where(Person.id == link.person_id).with_for_update())
    person = _live_person(session, raw)
    if locked.person_id is not None:
        raise ClaimError(409, "your account already has a profile")
    try:
        profile_service.validate_consent_rules(visibility, consent_public_listing)
    except profile_service.ProfileError as e:
        raise ClaimError(e.status, e.detail)
    if links.consume(session, LinkPurpose.claim, raw, account.id) is None:
        raise ClaimError(400, BAD_LINK)
    try:
        with session.begin_nested():
            account.person_id = person.id
            person.claimed = True
            person.visibility = visibility
            session.flush()
    except IntegrityError:  # another account got there first
        session.expire_all()
        raise ClaimError(400, BAD_LINK)
    profile_service.record_profile_consents(
        session, account, person, visibility, consent_public_listing
    )
    return person
