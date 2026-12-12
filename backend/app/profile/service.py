from datetime import UTC, datetime

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.config import settings
from app.entities import resolve_entity
from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    Consent,
    ConsentPurpose,
    Entity,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    LoginToken,
    PersonOrigin,
    Person,
    Verification,
    Visibility,
)
from app.pilot.erase import erase_path_data, suppress_person
from app.profile.schemas import EventIn, EventOut, ProfileCreate, ProfilePatch


CLAIM_WAITING = "Your claim is waiting for staff approval."


class ProfileError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def claim_pending(session: Session, person_id: int | None) -> bool:
    """True while a staff decision is outstanding for this person's claim."""
    if person_id is None:
        return False
    return (
        session.scalar(
            select(ClaimRequest.id).where(
                ClaimRequest.person_id == person_id,
                ClaimRequest.status == ClaimStatus.pending,
            )
        )
        is not None
    )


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


def validate_consent_rules(visibility: Visibility, consent_public_listing: bool) -> None:
    if visibility == Visibility.public_campus and not consent_public_listing:
        raise ProfileError(422, "public listing requires consent")


def record_profile_consents(
    session: Session,
    account: Account,
    person: Person,
    visibility: Visibility,
    consent_public_listing: bool,
) -> None:
    """Attest 18+ and record profile_storage (+ public_campus_listing if public) consents."""
    validate_consent_rules(visibility, consent_public_listing)
    account.adult_attested_at = datetime.now(UTC)
    _grant(session, account, person, ConsentPurpose.profile_storage)
    if visibility == Visibility.public_campus:
        _grant(session, account, person, ConsentPurpose.public_campus_listing)
    session.flush()


def create_profile(session: Session, account: Account, payload: ProfileCreate) -> Person:
    # Lock the account row so concurrent creates serialise (second gets 409, no orphan Person).
    locked = session.scalar(
        select(Account).where(Account.id == account.id).with_for_update()
    )
    session.refresh(locked)
    if locked.person_id is not None:
        raise ProfileError(409, "profile already exists")
    validate_consent_rules(payload.visibility, payload.consent_public_listing)
    branch = session.scalar(select(Branch).where(Branch.code == payload.branch_code))
    if branch is None:
        raise ProfileError(422, "unknown branch")
    person = Person(
        branch_id=branch.id,
        display_name=payload.display_name,
        batch_year=payload.batch_year,
        visibility=payload.visibility,
        claimed=True,
        origin=PersonOrigin.self_service,
    )
    session.add(person)
    session.flush()
    account.person_id = person.id
    record_profile_consents(
        session, account, person, payload.visibility, payload.consent_public_listing
    )
    return person


def update_profile(session: Session, account: Account, payload: ProfilePatch) -> Person:
    person = session.get(Person, account.person_id) if account.person_id else None
    if person is None:
        raise ProfileError(404, "no profile")
    _not_pending(session, person.id)
    if payload.visibility == Visibility.public_campus:
        if _active_listing(session, person.id) is None:
            if not payload.consent_public_listing:
                raise ProfileError(422, "public listing requires consent")
            _grant(session, account, person, ConsentPurpose.public_campus_listing)
    if payload.visibility is not None:
        person.visibility = payload.visibility
        if payload.visibility != Visibility.public_campus:
            person.card_slug = None  # going private ends the card link for good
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


_ENTITY_KIND = {
    EventKind.course: EntityKind.course,
    EventKind.project: EntityKind.project_domain,
    EventKind.internship: EntityKind.company,
    EventKind.job: EntityKind.role,
    EventKind.honor: EntityKind.honor_type,
    EventKind.certification: EntityKind.certification,
    EventKind.higher_study: EntityKind.program,
}


def _person(session: Session, account: Account) -> Person:
    person = session.get(Person, account.person_id) if account.person_id else None
    if person is None:
        raise ProfileError(409, "create your profile first")
    return person


def _not_pending(session: Session, person_id: int) -> None:
    """R6: a pending claimant may view the imported record but not edit it."""
    if claim_pending(session, person_id):
        raise ProfileError(409, CLAIM_WAITING)


def _writable_person(session: Session, account: Account) -> Person:
    person = _person(session, account)
    _not_pending(session, person.id)
    return person


def _own_event(session: Session, account: Account, event_id: int) -> Event:
    person = _writable_person(session, account)
    ev = session.scalar(select(Event).where(Event.id == event_id, Event.person_id == person.id))
    if ev is None:
        raise ProfileError(404, "event not found")
    return ev


def _apply(session: Session, ev: Event, payload: EventIn) -> None:
    kind = payload.kind
    title = payload.title
    entity_id = org_id = None
    if kind == EventKind.internship:
        company = resolve_entity(session, EntityKind.company, payload.org_name)
        entity_id = org_id = company.id
        title = payload.title or payload.name
    elif kind != EventKind.other_outcome:
        entity_id = resolve_entity(session, _ENTITY_KIND[kind], payload.name).id
        if kind == EventKind.job:
            org_id = resolve_entity(session, EntityKind.company, payload.org_name).id
    skill_ids = list(
        dict.fromkeys(resolve_entity(session, EntityKind.skill, r).id for r in payload.skills)
    )
    ev.kind = kind
    ev.title = title
    ev.entity_id = entity_id
    ev.org_entity_id = org_id
    ev.semester = payload.semester
    ev.start_date = payload.start_date
    ev.end_date = payload.end_date
    ev.channel = payload.channel
    ev.verification = Verification.self_reported
    session.add(ev)
    session.flush()
    session.query(EventSkill).filter(EventSkill.event_id == ev.id).delete()
    for sid in skill_ids:
        session.add(EventSkill(event_id=ev.id, entity_id=sid))
    session.flush()


def event_out(session: Session, ev: Event) -> EventOut:
    def ent_name(eid: int | None) -> str | None:
        return session.scalar(select(Entity.name).where(Entity.id == eid)) if eid else None

    name = ent_name(ev.entity_id)
    if ev.kind == EventKind.internship:
        name = ev.title
    skills = sorted(
        session.scalars(
            select(Entity.name)
            .join(EventSkill, EventSkill.entity_id == Entity.id)
            .where(EventSkill.event_id == ev.id)
        )
    )
    return EventOut(
        id=ev.id,
        kind=ev.kind,
        name=name,
        org_name=ent_name(ev.org_entity_id),
        title=ev.title,
        semester=ev.semester,
        start_date=ev.start_date,
        end_date=ev.end_date,
        skills=skills,
        channel=ev.channel,
        verification=ev.verification,
    )


def list_events(session: Session, account: Account) -> list[Event]:
    person = _person(session, account)
    return list(
        session.scalars(
            select(Event)
            .where(Event.person_id == person.id)
            .order_by(Event.semester.asc().nulls_last(), Event.start_date.asc().nulls_last(), Event.id)
        )
    )


def create_event(session: Session, account: Account, payload: EventIn) -> Event:
    person = _writable_person(session, account)
    ev = Event(person_id=person.id, kind=payload.kind)
    _apply(session, ev, payload)
    return ev


def replace_event(session: Session, account: Account, event_id: int, payload: EventIn) -> Event:
    ev = _own_event(session, account, event_id)
    _apply(session, ev, payload)
    return ev


def delete_event(session: Session, account: Account, event_id: int) -> None:
    ev = _own_event(session, account, event_id)
    session.delete(ev)
    session.flush()


def erase_account(session: Session, account: Account, confirm: str) -> None:
    """Erase the account, its person and events; consent rows survive anonymised."""
    if confirm.strip().lower() != account.email:
        raise ProfileError(422, "confirmation does not match your email")
    now = datetime.now(UTC)
    for c in session.scalars(
        select(Consent).where(Consent.account_id == account.id, Consent.withdrawn_at.is_(None))
    ):
        c.withdrawn_at = now
    session.flush()
    person_id = account.person_id
    if claim_pending(session, person_id):
        # An unverified claimant does not own the record: erase only their account
        # (the pending ClaimRequest cascades) and leave the person unclaimed.
        person_id = None
    if person_id is not None:
        suppress_person(session, person_id)
        erase_path_data(session, person_id)
        event_ids = select(Event.id).where(Event.person_id == person_id)
        session.execute(delete(EventSkill).where(EventSkill.event_id.in_(event_ids)))
        session.execute(delete(Event).where(Event.person_id == person_id))
    email = account.email
    session.execute(delete(Account).where(Account.id == account.id))
    if person_id is not None:
        session.execute(delete(Person).where(Person.id == person_id))
    session.execute(delete(LoginToken).where(LoginToken.email == email))
    session.expire_all()
