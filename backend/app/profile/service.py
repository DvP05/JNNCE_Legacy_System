from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.models import Account, Branch, Consent, ConsentPurpose, Person, Visibility
from app.profile.schemas import ProfileCreate, ProfilePatch


class ProfileError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def _active_listing(session: Session, person_id: int) -> Consent | None:
    return session.scalar(
        select(Consent).where(
            Consent.person_id == person_id,
            Consent.purpose == ConsentPurpose.public_campus_listing,
            Consent.withdrawn_at.is_(None),
        )
    )


def _grant(session: Session, account: Account, person: Person, purpose: ConsentPurpose) -> None:
    session.add(
        Consent(
            account_id=account.id,
            person_id=person.id,
            purpose=purpose,
            policy_version=settings.policy_version,
        )
    )


def create_profile(session: Session, account: Account, payload: ProfileCreate) -> Person:
    if account.person_id is not None:
        raise ProfileError(409, "profile already exists")
    public = payload.visibility == Visibility.public_campus
    if public and not payload.consent_public_listing:
        raise ProfileError(422, "public listing requires consent")
    branch = session.scalar(select(Branch).where(Branch.code == payload.branch_code))
    if branch is None:
        raise ProfileError(422, "unknown branch")
    person = Person(
        branch_id=branch.id,
        display_name=payload.display_name,
        batch_year=payload.batch_year,
        visibility=payload.visibility,
        claimed=True,
    )
    session.add(person)
    session.flush()
    account.person_id = person.id
    _grant(session, account, person, ConsentPurpose.profile_storage)
    if public:
        _grant(session, account, person, ConsentPurpose.public_campus_listing)
    session.flush()
    return person


def update_profile(session: Session, account: Account, payload: ProfilePatch) -> Person:
    person = session.get(Person, account.person_id) if account.person_id else None
    if person is None:
        raise ProfileError(404, "no profile")
    if payload.visibility == Visibility.public_campus:
        if _active_listing(session, person.id) is None:
            if not payload.consent_public_listing:
                raise ProfileError(422, "public listing requires consent")
            _grant(session, account, person, ConsentPurpose.public_campus_listing)
    if payload.visibility is not None:
        person.visibility = payload.visibility
        if payload.visibility == Visibility.aggregate_only:
            active = _active_listing(session, person.id)
            if active is not None:
                active.withdrawn_at = datetime.now(UTC)
    if payload.display_name is not None:
        person.display_name = payload.display_name
    session.flush()
    return person


def list_consents(session: Session, account: Account) -> list[Consent]:
    return list(
        session.scalars(
            select(Consent).where(Consent.account_id == account.id).order_by(Consent.id)
        )
    )
