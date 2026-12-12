from fastapi import HTTPException
from sqlalchemy import delete, select, update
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
    ProctorBlock,
    ProctorMentee,
    RoadmapStep,
    SingleUseLink,
    StudentTarget,
    StudentUsn,
    TimeCapsuleLetter,
)
from app.pilot.usn import usn_hmac


def _department_usns(session: Session, person_id: int) -> list[tuple[int, str]]:
    """(branch_id, usn) for every department ``person_contact`` USN the person holds.

    A USN the person merely typed (``student_usn``) is unverified and never counts:
    erasing it must not suppress or strip the sheet row of whoever really owns it.
    """
    return [
        (branch_id, usn)
        for branch_id, usn in session.execute(
            select(PersonContact.branch_id, PersonContact.usn).where(
                PersonContact.person_id == person_id
            )
        )
    ]


def suppress_person(session: Session, person_id: int) -> None:
    """Remember an erased person's department USN(s) (as HMACs) so a re-import skips them.

    A typed ``student_usn`` is never suppressed; it is simply deleted with the person.
    """
    for _, usn in _department_usns(session, person_id):
        session.execute(
            pg_insert(ErasedUsn)
            .values(usn_hmac=usn_hmac(usn))
            .on_conflict_do_nothing(index_elements=["usn_hmac"])
        )


def erase_path_data(session: Session, person_id: int) -> None:
    """Delete a person's path rows and the proctor-sheet rows carrying their department USN.

    Call before the person row is deleted, while their contact rows still exist. A typed
    ``student_usn`` row is deleted but never removes anyone's sheet row.
    """
    for branch_id, usn in _department_usns(session, person_id):
        session.execute(
            delete(ProctorMentee).where(
                ProctorMentee.branch_id == branch_id, ProctorMentee.usn == usn
            )
        )
    session.execute(delete(ProctorBlock).where(ProctorBlock.person_id == person_id))
    session.execute(delete(RoadmapStep).where(RoadmapStep.person_id == person_id))
    session.execute(delete(StudentTarget).where(StudentTarget.person_id == person_id))
    session.execute(delete(StudentUsn).where(StudentUsn.person_id == person_id))
    session.execute(
        delete(TimeCapsuleLetter).where(TimeCapsuleLetter.author_person_id == person_id)
    )
    session.execute(update(Person).where(Person.id == person_id).values(card_slug=None))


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
    erase_path_data(session, person_id)
    event_ids = select(Event.id).where(Event.person_id == person_id)
    session.execute(delete(EventSkill).where(EventSkill.event_id.in_(event_ids)))
    session.execute(delete(Event).where(Event.person_id == person_id))
    session.execute(delete(InviteOutbox).where(InviteOutbox.person_id == person_id))
    session.execute(delete(ClaimRequest).where(ClaimRequest.person_id == person_id))
    session.execute(delete(SingleUseLink).where(SingleUseLink.person_id == person_id))
    session.execute(delete(Person).where(Person.id == person_id))  # contact cascades
    session.expire_all()
