"""Time-capsule letters: alumni write to juniors; staff moderate; opened by semester."""

from datetime import UTC, datetime

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE, PILOT_BRANCH_SHORT
from app.config import settings
from app.growth.alumni import current_semester, is_alumnus
from app.growth.schemas import ReaderLetterOut, ReaderLettersOut
from app.models import (
    Account,
    Branch,
    Entity,
    EntityKind,
    Event,
    EventKind,
    LetterStatus,
    Person,
    TimeCapsuleLetter,
    Visibility,
)
from app.path.students import is_student
from app.pathway.service import _branch, _cohort_stmt, _role_hidden
from app.privacy import counted_person
from app.profile.service import CLAIM_WAITING, claim_pending

BODY_MAX = 1200
MAX_LIVE = 3
NOT_HELD = "Write about a role you held."
LIMIT = "You can have 3 letters at a time."
ALREADY = "Already decided."
NOT_ALUMNUS = "Letters are for alumni."
NOT_COUNTED = "Your profile must count before you can leave a letter."
BODY_RANGE = f"A letter must be between 1 and {BODY_MAX} characters."
SIGNED_OUT = "Seniors leave letters for juniors; sign in as a student to read them."
TEASER = "More letters from seniors open in later semesters."


class LetterError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def _person(session: Session, account: Account) -> Person | None:
    return session.get(Person, account.person_id) if account.person_id is not None else None


def _counted(session: Session, person_id: int) -> bool:
    return (
        session.scalar(select(Person.id).where(Person.id == person_id, counted_person()))
        is not None
    )


def letter_roles(session: Session, account: Account) -> list[tuple[str, str]]:
    """(key, name) of roles from the author's own jobs; empty unless a counted alumnus."""
    person = _person(session, account)
    if person is None or not is_alumnus(session, person) or not _counted(session, person.id):
        return []
    return [
        (k, n)
        for k, n in session.execute(
            select(Entity.key, Entity.name)
            .join(Event, Event.entity_id == Entity.id)
            .where(
                Event.person_id == person.id,
                Event.kind == EventKind.job,
                Entity.kind == EntityKind.role,
            )
            .distinct()
            .order_by(Entity.name, Entity.key)
        ).all()
    ]


def create(
    session: Session, account: Account, role_key: str, open_semester: int, body: str
) -> TimeCapsuleLetter:
    person = _person(session, account)
    if person is None:
        raise LetterError(409, "Create your profile first.")
    if claim_pending(session, person.id):  # R6
        raise LetterError(409, CLAIM_WAITING)
    if not is_alumnus(session, person):
        raise LetterError(422, NOT_ALUMNUS)
    if not _counted(session, person.id):
        raise LetterError(422, NOT_COUNTED)
    if role_key not in dict(letter_roles(session, account)):
        raise LetterError(422, NOT_HELD)
    text = body.strip()
    if not 1 <= len(text) <= BODY_MAX:
        raise LetterError(422, BODY_RANGE)
    if not 1 <= open_semester <= 8:
        raise LetterError(422, "Pick a semester from 1 to 8.")
    role = session.scalar(
        select(Entity).where(Entity.kind == EntityKind.role, Entity.key == role_key)
    )
    # Serialise this author's writes so two requests cannot both pass the limit.
    session.scalar(select(Person.id).where(Person.id == person.id).with_for_update())
    live = session.scalar(
        select(func.count())
        .select_from(TimeCapsuleLetter)
        .where(
            TimeCapsuleLetter.author_person_id == person.id,
            TimeCapsuleLetter.status != LetterStatus.rejected,
        )
    )
    if live >= MAX_LIVE:
        raise LetterError(422, LIMIT)
    row = TimeCapsuleLetter(
        author_person_id=person.id,
        role_entity_id=role.id,
        open_semester=open_semester,
        body=text,
        status=LetterStatus.pending,
    )
    session.add(row)
    session.flush()
    session.refresh(row)
    return row


def mine(session: Session, account: Account) -> list[tuple[TimeCapsuleLetter, Entity]]:
    if account.person_id is None:
        return []
    return [
        (row, role)
        for row, role in session.execute(
            select(TimeCapsuleLetter, Entity)
            .join(Entity, Entity.id == TimeCapsuleLetter.role_entity_id)
            .where(TimeCapsuleLetter.author_person_id == account.person_id)
            .order_by(TimeCapsuleLetter.created_at.desc(), TimeCapsuleLetter.id.desc())
        ).all()
    ]


def delete_own(session: Session, account: Account, letter_id: int) -> None:
    row = session.get(TimeCapsuleLetter, letter_id)
    if row is None or account.person_id is None or row.author_person_id != account.person_id:
        raise LetterError(404, "Letter not found.")
    if claim_pending(session, account.person_id):
        raise LetterError(409, CLAIM_WAITING)
    session.delete(row)


def staff_list(session: Session, status: LetterStatus | None) -> list[dict]:
    stmt = (
        select(TimeCapsuleLetter, Entity, Person, Account.email)
        .join(Entity, Entity.id == TimeCapsuleLetter.role_entity_id)
        .join(Person, Person.id == TimeCapsuleLetter.author_person_id)
        .outerjoin(Account, Account.person_id == Person.id)
        .order_by(TimeCapsuleLetter.created_at, TimeCapsuleLetter.id)
    )
    if status is not None:
        stmt = stmt.where(TimeCapsuleLetter.status == status)
    return [
        {
            "id": lt.id,
            "role_key": role.key,
            "role_name": role.name,
            "open_semester": lt.open_semester,
            "body": lt.body,
            "status": lt.status.value,
            "created_at": lt.created_at,
            "decided_at": lt.decided_at,
            "author_person_id": person.id,
            "author_display_name": person.display_name,
            "author_batch_year": person.batch_year,
            "email": email,
        }
        for lt, role, person, email in session.execute(stmt).all()
    ]


def decide(session: Session, staff: Account, letter_id: int, status: LetterStatus) -> None:
    row = session.scalar(
        select(TimeCapsuleLetter).where(TimeCapsuleLetter.id == letter_id).with_for_update()
    )
    if row is None:
        raise LetterError(404, "Letter not found.")
    if row.status != LetterStatus.pending:
        raise LetterError(409, ALREADY)
    row.status = status
    row.decided_at = datetime.now(UTC)
    row.decided_by_account_id = staff.id
    session.flush()


def _byline(person: Person) -> str:
    if person.visibility == Visibility.public_campus:
        return f"{person.display_name}, Class of {person.batch_year}"
    return f"A {PILOT_BRANCH_SHORT} senior, Class of {person.batch_year}"


def reader_student(session: Session, account: Account | None) -> Person | None:
    """The signed-in current student (not a claim-pending claimant), else None."""
    if account is None or account.person_id is None:
        return None
    person = session.get(Person, account.person_id)
    if person is None or not is_student(person) or claim_pending(session, person.id):
        return None
    code = session.scalar(select(Branch.code).where(Branch.id == person.branch_id))
    if code != PILOT_BRANCH_CODE:
        return None
    return person


def for_role(
    session: Session, account: Account | None, role_key: str
) -> ReaderLettersOut:
    role = session.scalar(
        select(Entity).where(Entity.kind == EntityKind.role, Entity.key == role_key)
    )
    if role is None:
        raise LookupError(role_key)
    branch = _branch(session, PILOT_BRANCH_CODE)
    if _role_hidden(session, branch.id, role.id):  # same 404 as the role page
        raise LookupError(role_key)
    reader = reader_student(session, account)
    if reader is None:
        return ReaderLettersOut(letters=[], teaser=None, note=SIGNED_OUT)
    sem = current_semester(reader.batch_year)
    year = datetime.now(UTC).year
    cohort = (
        session.scalar(
            select(func.count()).select_from(_cohort_stmt(branch.id, role.id, False).subquery())
        )
        or 0
    )
    # Below K_MIN an anonymous byline could single someone out: public authors only.
    public_only = (
        (Person.visibility == Visibility.public_campus,) if cohort < settings.k_min else ()
    )
    rows = session.execute(
        select(TimeCapsuleLetter, Person)
        .join(Person, Person.id == TimeCapsuleLetter.author_person_id)
        .join(Branch, Branch.id == Person.branch_id)
        .where(
            TimeCapsuleLetter.role_entity_id == role.id,
            TimeCapsuleLetter.status == LetterStatus.published,
            Branch.code == PILOT_BRANCH_CODE,
            Person.batch_year < year,
            counted_person(),
            *public_only,
            exists().where(
                Event.person_id == Person.id,
                Event.kind == EventKind.job,
                Event.entity_id == TimeCapsuleLetter.role_entity_id,
            ),
        )
        .order_by(TimeCapsuleLetter.decided_at.desc(), TimeCapsuleLetter.id.desc())
    ).all()
    open_, locked = [], False
    for lt, p in rows:
        if lt.open_semester <= sem:
            open_.append(
                ReaderLetterOut(
                    id=lt.id, open_semester=lt.open_semester, body=lt.body, byline=_byline(p)
                )
            )
        else:
            locked = True
    return ReaderLettersOut(letters=open_, teaser=TEASER if locked else None, note=None)
