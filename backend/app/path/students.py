from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Account, Person, PersonContact, StudentUsn
from app.profile.service import CLAIM_WAITING, claim_pending


class PathError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def is_student(person: Person, today: date | None = None) -> bool:
    """A current student graduates this year or later (checked at read time)."""
    year = (today or datetime.now(UTC).date()).year
    return person.batch_year >= year


def path_person(session: Session, account: Account) -> Person:
    person = (
        session.get(Person, account.person_id) if account.person_id is not None else None
    )
    if person is None:
        raise PathError(404, "Create your profile first.")
    return person


def require_student(session: Session, account: Account) -> Person:
    person = path_person(session, account)
    if not is_student(person):
        raise PathError(403, "My path is for current students.")
    return person


def require_path_writer(session: Session, account: Account) -> Person:
    person = require_student(session, account)
    if claim_pending(session, person.id):
        raise PathError(409, CLAIM_WAITING)
    return person


def student_usn_for(session: Session, person_id: int) -> str | None:
    """The identity-checked USN if one exists, otherwise the one the student typed."""
    usn = session.scalar(select(PersonContact.usn).where(PersonContact.person_id == person_id))
    if usn is not None:
        return usn
    return session.scalar(select(StudentUsn.usn).where(StudentUsn.person_id == person_id))
