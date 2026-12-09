from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.models import (
    Account,
    ClaimRequest,
    ErasedUsn,
    Event,
    EventSkill,
    InviteOutbox,
    Person,
    PersonContact,
    SingleUseLink,
)
from app.pilot.usn import usn_hmac


def suppress_person(session: Session, person_id: int) -> None:
    """Remember an erased person's USN (as an HMAC) so a re-import skips it."""
    usn = session.scalar(select(PersonContact.usn).where(PersonContact.person_id == person_id))
    if usn is None:
        return
    session.execute(
        pg_insert(ErasedUsn)
        .values(usn_hmac=usn_hmac(usn))
        .on_conflict_do_nothing(index_elements=["usn_hmac"])
    )


def erase_imported_person(session: Session, staff: Account, person_id: int, confirm: str) -> None:
    person = session.scalar(select(Person).where(Person.id == person_id).with_for_update())
    if person is None:
        raise HTTPException(status_code=404, detail="not found")
    if session.scalar(select(Account.id).where(Account.person_id == person_id)) is not None:
        raise HTTPException(
            status_code=409,
            detail="This person has an account; they can erase it from their profile.",
        )
    if confirm.strip() != person.display_name:
        raise HTTPException(
            status_code=422, detail="Type the person's name exactly to confirm."
        )
    suppress_person(session, person_id)
    event_ids = select(Event.id).where(Event.person_id == person_id)
    session.execute(delete(EventSkill).where(EventSkill.event_id.in_(event_ids)))
    session.execute(delete(Event).where(Event.person_id == person_id))
    session.execute(delete(InviteOutbox).where(InviteOutbox.person_id == person_id))
    session.execute(delete(ClaimRequest).where(ClaimRequest.person_id == person_id))
    session.execute(delete(SingleUseLink).where(SingleUseLink.person_id == person_id))
    session.execute(delete(Person).where(Person.id == person_id))  # contact cascades
    session.expire_all()
