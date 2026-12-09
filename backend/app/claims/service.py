import hmac
from dataclasses import dataclass
from datetime import timedelta
from typing import Literal

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import links
from app.auth import tokens
from app.config import settings
from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    Consent,
    Event,
    LinkPurpose,
    LinkSendMode,
    Person,
    PersonContact,
    PersonOrigin,
    SingleUseLink,
    Visibility,
)
from app.pilot.usn import normalize_usn
from app.profile import service as profile_service

CLAIM_TTL = timedelta(days=14)
BAD_LINK = "link invalid or expired"
WRONG_USN = "That USN doesn't match this record."
ALREADY_DECIDED = "Already decided."
STAFF_LIST_LIMIT = 500
MAX_WRONG_USN = 5  # wrong USNs per claim link before it is voided


class ClaimError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


class WrongUsn(ClaimError):
    """A wrong or missing USN; the route records it against the link after rolling back."""

    def __init__(self, link_id: int) -> None:
        super().__init__(422, WRONG_USN)
        self.link_id = link_id


@dataclass
class ClaimOutcome:
    status: Literal["claimed", "pending"]
    person: Person


def _claimable(session: Session, person: Person) -> bool:
    if person.origin not in (PersonOrigin.seed, PersonOrigin.import_):
        return False
    return session.scalar(select(Account.id).where(Account.person_id == person.id)) is None


def issue_claim_link(
    session: Session,
    staff: Account,
    person_id: int,
    send_mode: LinkSendMode = LinkSendMode.shared,
) -> tuple[str, object]:
    person = session.get(Person, person_id)
    if person is None:
        raise ClaimError(404, "person not found")
    if not _claimable(session, person):
        raise ClaimError(422, "only unclaimed pre-loaded records can be claimed")
    raw = links.issue(session, LinkPurpose.claim, person.id, staff.id, CLAIM_TTL, send_mode)
    return f"{settings.public_base_url}/claim#token={raw}", tokens.utcnow() + CLAIM_TTL


def _live_person(session: Session, raw: str) -> Person:
    link = links.peek(session, LinkPurpose.claim, raw)
    person = session.get(Person, link.person_id) if link else None
    if person is None or not _claimable(session, person):
        raise ClaimError(400, BAD_LINK)
    return person


def _is_email_mode(link) -> bool:
    # Links without a mode (Phase 2b) get the stricter shared-link rule.
    return link.send_mode == LinkSendMode.email


def preview(session: Session, raw: str) -> dict:
    person = _live_person(session, raw)
    link = links.peek(session, LinkPurpose.claim, raw)
    branch = session.get(Branch, person.branch_id)
    events = session.scalar(select(func.count()).select_from(Event).where(Event.person_id == person.id))
    has_contact = session.get(PersonContact, person.id) is not None
    return {
        "display_name": person.display_name,
        "batch_year": person.batch_year,
        "branch_code": branch.code if branch else "",
        "events": events or 0,
        "needs_usn": has_contact and not _is_email_mode(link),
    }


def _usn_matches(contact: PersonContact, usn: str | None) -> bool:
    given = normalize_usn(usn or "")
    return bool(given) and hmac.compare_digest(given, normalize_usn(contact.usn))


def confirm(
    session: Session,
    account: Account,
    raw: str,
    visibility: Visibility,
    consent_public_listing: bool,
    usn: str | None = None,
) -> ClaimOutcome:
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

    contact = session.get(PersonContact, person.id)
    pending_request: ClaimRequest | None = None
    if contact is not None:
        email_matched = bool(contact.email) and tokens.normalize_email(
            account.email
        ) == tokens.normalize_email(contact.email)
        if _is_email_mode(link):
            if not email_matched:
                pending_request = ClaimRequest(
                    send_mode=LinkSendMode.email, usn_matched=False, email_matched=False
                )
        else:
            if not _usn_matches(contact, usn):
                # The link stays unused. The route records the attempt against the link
                # (voided after MAX_WRONG_USN), and CLAIM_PER_IP counts it too.
                raise WrongUsn(link.id)
            pending_request = ClaimRequest(
                send_mode=LinkSendMode.shared, usn_matched=True, email_matched=email_matched
            )
    if pending_request is None:
        try:
            profile_service.validate_consent_rules(visibility, consent_public_listing)
        except profile_service.ProfileError as e:
            raise ClaimError(e.status, e.detail)

    used = links.consume(session, LinkPurpose.claim, raw, account.id)
    if used is None:
        raise ClaimError(400, BAD_LINK)
    if pending_request is not None:
        # Unverified until staff approve: never claimed, never public.
        visibility = Visibility.aggregate_only
        consent_public_listing = False
    try:
        with session.begin_nested():
            account.person_id = person.id
            person.claimed = pending_request is None
            person.visibility = visibility
            if pending_request is not None:
                pending_request.person_id = person.id
                pending_request.account_id = account.id
                pending_request.link_id = used.id
                pending_request.status = ClaimStatus.pending
                session.add(pending_request)
            session.flush()
    except IntegrityError:  # another account got there first
        session.expire_all()
        raise ClaimError(400, BAD_LINK)
    profile_service.record_profile_consents(
        session, account, person, visibility, consent_public_listing
    )
    return ClaimOutcome(
        status="pending" if pending_request is not None else "claimed", person=person
    )


def record_wrong_usn(session: Session, link_id: int) -> None:
    """Count a wrong USN against the link; caller commits.

    The budget is per person: the failed attempts of all of the person's live (unused,
    unexpired) claim links are summed, and at MAX_WRONG_USN every live link is voided, so
    holding several links does not multiply the guesses. Reissuing restarts the count.
    """
    person_id = session.scalar(select(SingleUseLink.person_id).where(SingleUseLink.id == link_id))
    if person_id is None:
        return
    # Serialise concurrent wrong attempts across one person's links so none is undercounted.
    session.scalar(select(Person.id).where(Person.id == person_id).with_for_update())
    session.execute(
        update(SingleUseLink)
        .where(SingleUseLink.id == link_id)
        .values(failed_attempts=SingleUseLink.failed_attempts + 1)
    )
    now = tokens.utcnow()
    live = (
        SingleUseLink.person_id == person_id,
        SingleUseLink.purpose == LinkPurpose.claim,
        SingleUseLink.used_at.is_(None),
        SingleUseLink.expires_at > now,
    )
    total = session.scalar(select(func.coalesce(func.sum(SingleUseLink.failed_attempts), 0)).where(*live))
    if total is not None and total >= MAX_WRONG_USN:
        # Only shared links (a null mode counts as shared): an emailed link takes no USN
        # guesses, so a guesser must not be able to void the real invitee's email link.
        shared = or_(SingleUseLink.send_mode.is_(None), SingleUseLink.send_mode != LinkSendMode.email)
        session.execute(update(SingleUseLink).where(*live, shared).values(expires_at=now))


# ---- staff approval queue ----


def list_requests(session: Session, status: ClaimStatus) -> list[dict]:
    rows = session.execute(
        select(ClaimRequest, Person, Account)
        .join(Person, Person.id == ClaimRequest.person_id)
        .join(Account, Account.id == ClaimRequest.account_id)
        .where(ClaimRequest.status == status)
        .order_by(ClaimRequest.created_at, ClaimRequest.id)
        .limit(STAFF_LIST_LIMIT)
    ).all()
    return [
        {
            "id": cr.id,
            "person_id": p.id,
            "display_name": p.display_name,
            "batch_year": p.batch_year,
            "claimant_email": a.email,
            "send_mode": cr.send_mode,
            "usn_matched": cr.usn_matched,
            "email_matched": cr.email_matched,
            "created_at": cr.created_at,
        }
        for cr, p, a in rows
    ]


def _pending_for_decision(session: Session, claim_id: int) -> ClaimRequest:
    cr = session.scalar(
        select(ClaimRequest).where(ClaimRequest.id == claim_id).with_for_update()
    )
    if cr is None:
        raise ClaimError(404, "claim not found")
    if cr.status != ClaimStatus.pending:
        raise ClaimError(409, ALREADY_DECIDED)
    return cr


def approve(session: Session, staff: Account, claim_id: int) -> None:
    cr = _pending_for_decision(session, claim_id)
    person = session.scalar(select(Person).where(Person.id == cr.person_id).with_for_update())
    cr.status = ClaimStatus.approved
    cr.decided_at = tokens.utcnow()
    cr.decided_by_account_id = staff.id
    person.claimed = True
    session.flush()


def reject(session: Session, staff: Account, claim_id: int) -> None:
    cr = _pending_for_decision(session, claim_id)
    person = session.scalar(select(Person).where(Person.id == cr.person_id).with_for_update())
    account = session.scalar(
        select(Account).where(Account.id == cr.account_id).with_for_update()
    )
    now = tokens.utcnow()
    cr.status = ClaimStatus.rejected
    cr.decided_at = now
    cr.decided_by_account_id = staff.id
    if account is not None and account.person_id == person.id:
        account.person_id = None
    for c in session.scalars(
        select(Consent).where(
            Consent.account_id == cr.account_id,
            Consent.person_id == person.id,
            Consent.withdrawn_at.is_(None),
        )
    ):
        c.withdrawn_at = now
    person.claimed = False
    person.visibility = Visibility.aggregate_only
    session.flush()
