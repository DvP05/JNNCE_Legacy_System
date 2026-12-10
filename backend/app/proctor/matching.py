"""Who a proctor is, and which student account (if any) stands behind a sheet row."""

from fastapi import Depends, HTTPException
from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE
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

BRANCH = PILOT_BRANCH_CODE


def proctor_for_email(session: Session, email: str) -> Proctor | None:
    return session.scalar(
        select(Proctor)
        .join(Branch, Branch.id == Proctor.branch_id)
        .where(Branch.code == BRANCH, func.lower(Proctor.email) == normalize_email(email))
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
    """The signed-up student whose USN is on this sheet row and who isn't blocked for it.

    Department data wins (ruling 7a.10): if anyone in the branch holds the USN through
    ``person_contact``, only that person can match; people who merely typed it never do.
    """
    dept_id = session.scalar(
        select(PersonContact.person_id).where(
            PersonContact.branch_id == mentee.branch_id, PersonContact.usn == mentee.usn
        )
    )
    if dept_id is not None:
        ids = [dept_id]
    else:
        ids = list(
            session.scalars(
                select(StudentUsn.person_id).where(
                    StudentUsn.branch_id == mentee.branch_id, StudentUsn.usn == mentee.usn
                )
            )
        )
    if not ids:
        return None
    candidates = session.scalars(
        select(Person)
        .where(
            Person.id.in_(ids),
            Person.branch_id == mentee.branch_id,
            exists().where(Account.person_id == Person.id),
            ~exists().where(
                ProctorBlock.proctor_id == mentee.proctor_id,
                ProctorBlock.person_id == Person.id,
            ),
        )
        .order_by(Person.id)
    ).all()
    for person in candidates:
        # A typer with their own (different) department USN is matched by that one instead.
        if student_usn_for(session, person.id) == mentee.usn and is_student(person):
            return person
    return None
