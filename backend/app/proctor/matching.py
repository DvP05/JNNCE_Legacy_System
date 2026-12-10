"""Who a proctor is, and which student account (if any) stands behind a sheet row."""

from fastapi import Depends, HTTPException
from sqlalchemy import exists, or_, select
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.auth.tokens import normalize_email
from app.db import get_session
from app.models import (
    Account,
    Branch,
    Person,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    StudentUsn,
)
from app.path.students import is_student, student_usn_for

BRANCH = "CSE"


def proctor_for_email(session: Session, email: str) -> Proctor | None:
    return session.scalar(
        select(Proctor)
        .join(Branch, Branch.id == Proctor.branch_id)
        .where(Branch.code == BRANCH, Proctor.email == normalize_email(email))
        .order_by(Proctor.id)
        .limit(1)
    )


def current_proctor(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Proctor:
    proctor = proctor_for_email(session, account.email)
    if proctor is None:
        raise HTTPException(status_code=404, detail="Not Found")
    return proctor


def matched_person(session: Session, mentee: ProctorMentee) -> Person | None:
    """The signed-up student whose USN is on this sheet row and who isn't blocked for it."""
    candidates = session.scalars(
        select(Person)
        .outerjoin(PersonContact, PersonContact.person_id == Person.id)
        .outerjoin(StudentUsn, StudentUsn.person_id == Person.id)
        .where(
            Person.branch_id == mentee.branch_id,
            or_(
                (PersonContact.branch_id == mentee.branch_id) & (PersonContact.usn == mentee.usn),
                (StudentUsn.branch_id == mentee.branch_id) & (StudentUsn.usn == mentee.usn),
            ),
            exists().where(Account.person_id == Person.id),
            ~exists().where(
                ProctorBlock.proctor_id == mentee.proctor_id,
                ProctorBlock.person_id == Person.id,
            ),
        )
        .order_by(Person.id)
        .distinct()
    ).all()
    for person in candidates:
        # The department USN wins over a typed one, so re-check the effective USN.
        if student_usn_for(session, person.id) == mentee.usn and is_student(person):
            return person
    return None
