from datetime import UTC, datetime

from sqlalchemy import delete, exists, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import (
    Account,
    Consent,
    ConsentPurpose,
    Person,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    StudentUsn,
)
from app.path.schemas import ShareStateOut
from app.path.students import PathError
from app.pilot.usn import is_valid_usn, normalize_usn
from app.profile.service import _grant

NO_PROCTOR = "Your department hasn't listed a proctor for you yet."
USN_TAKEN = "This USN is already linked; ask your department."


def _active_sharing(person_id: int):
    return (
        Consent.person_id == person_id,
        Consent.purpose == ConsentPurpose.proctor_sharing,
        Consent.withdrawn_at.is_(None),
    )


def is_sharing(session: Session, person_id: int) -> bool:
    """True while any proctor_sharing consent for the person is unwithdrawn."""
    return bool(session.scalar(select(exists().where(*_active_sharing(person_id)))))


def _usn_and_source(session: Session, person_id: int) -> tuple[str | None, str | None]:
    dept = session.scalar(select(PersonContact.usn).where(PersonContact.person_id == person_id))
    if dept is not None:
        return dept, "department"
    mine = session.scalar(select(StudentUsn.usn).where(StudentUsn.person_id == person_id))
    return (mine, "you") if mine is not None else (None, None)


def proctor_name_for(session: Session, person: Person, usn: str | None) -> str | None:
    if usn is None:
        return None
    return session.scalar(
        select(Proctor.name)
        .join(ProctorMentee, ProctorMentee.proctor_id == Proctor.id)
        .where(
            ProctorMentee.branch_id == person.branch_id,
            ProctorMentee.usn == usn,
            ~exists().where(
                ProctorBlock.proctor_id == Proctor.id, ProctorBlock.person_id == person.id
            ),
        )
        .order_by(Proctor.id)
        .limit(1)
    )


def share_state(session: Session, person: Person) -> ShareStateOut:
    usn, source = _usn_and_source(session, person.id)
    sharing = is_sharing(session, person.id)
    name = proctor_name_for(session, person, usn)
    return ShareStateOut(
        sharing=sharing,
        usn_known=usn is not None,
        usn_source=source,  # type: ignore[arg-type]
        proctor_name=name,
        notice=NO_PROCTOR if sharing and name is None else None,
    )


def _store_usn(session: Session, person: Person, raw: str) -> None:
    usn = normalize_usn(raw)
    if not is_valid_usn(usn):
        raise PathError(422, "Not a valid VTU USN (e.g. 4JN19CS001).")
    taken = session.scalar(
        select(Person.id)
        .outerjoin(PersonContact, PersonContact.person_id == Person.id)
        .outerjoin(StudentUsn, StudentUsn.person_id == Person.id)
        .where(
            Person.id != person.id,
            or_(
                (PersonContact.branch_id == person.branch_id) & (PersonContact.usn == usn),
                (StudentUsn.branch_id == person.branch_id) & (StudentUsn.usn == usn),
            ),
        )
        .limit(1)
    )
    if taken is not None:
        raise PathError(409, USN_TAKEN)
    row = session.get(StudentUsn, person.id)
    try:
        if row is None:
            session.add(StudentUsn(person_id=person.id, branch_id=person.branch_id, usn=usn))
        else:
            row.usn = usn
        session.flush()
    except IntegrityError as e:
        session.rollback()
        raise PathError(409, USN_TAKEN) from e


def set_sharing(
    session: Session, account: Account, person: Person, sharing: bool, usn: str | None
) -> None:
    # Serialise share/withdraw per person so two concurrent "share on" requests
    # cannot both see no active consent and grant twice.
    session.scalar(select(Person.id).where(Person.id == person.id).with_for_update())
    if not sharing:
        # Withdraw every active row, so a duplicate left by an older race is cleared too.
        session.execute(
            update(Consent)
            .where(*_active_sharing(person.id))
            .values(withdrawn_at=datetime.now(UTC))
        )
        # A typed USN is kept only while sharing (ruling P10), so a non-sharing
        # account can never hold someone else's USN. Department USNs are untouched.
        session.execute(delete(StudentUsn).where(StudentUsn.person_id == person.id))
        session.flush()
        return
    known, source = _usn_and_source(session, person.id)
    if source != "department" and usn is not None and usn.strip():
        _store_usn(session, person, usn)
    elif known is None:
        raise PathError(422, "Enter your USN to share with your proctor.")
    if not is_sharing(session, person.id):
        _grant(session, account, person, ConsentPurpose.proctor_sharing)
    session.flush()


def usn_known(session: Session, person_id: int) -> bool:
    return _usn_and_source(session, person_id)[0] is not None
