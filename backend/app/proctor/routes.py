from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import delete, exists, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.deps import current_staff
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
from app.proctor.matching import BRANCH
from app.proctor.matching import current_proctor
from app.proctor.views import (
    MenteeDetail,
    MenteeFilter,
    MenteeRow,
    StaffMenteeRow,
    mentee_detail,
    mentee_rows,
    own_mentee,
    sharing_person,
    staff_mentee_rows,
    typed_usn_person,
)

NO_LINK = "No student account is linked to this mentee."

router = APIRouter(prefix="/api/proctor")
staff_router = APIRouter(prefix="/api/staff/proctors")


def _mentee_or_404(session: Session, proctor_id: int, mentee_id: int) -> ProctorMentee:
    mentee = own_mentee(session, proctor_id, mentee_id)
    if mentee is None:
        raise HTTPException(status_code=404, detail="Mentee not found.")
    return mentee


@router.get("/mentees", response_model=list[MenteeRow])
def list_mentees(
    filter: MenteeFilter | None = None,
    proctor: Proctor = Depends(current_proctor),
    session: Session = Depends(get_session),
) -> list[MenteeRow]:
    return mentee_rows(session, proctor.id, filter)


@router.get("/mentees/{mentee_id}", response_model=MenteeDetail)
def get_mentee(
    mentee_id: int,
    proctor: Proctor = Depends(current_proctor),
    session: Session = Depends(get_session),
) -> MenteeDetail:
    return mentee_detail(session, _mentee_or_404(session, proctor.id, mentee_id))


@router.post("/mentees/{mentee_id}/discussed", status_code=204)
def mark_discussed(
    mentee_id: int,
    proctor: Proctor = Depends(current_proctor),
    session: Session = Depends(get_session),
) -> Response:
    mentee = _mentee_or_404(session, proctor.id, mentee_id)
    mentee.last_discussed_at = datetime.now(UTC)
    session.commit()
    return Response(status_code=204)


@router.post("/mentees/{mentee_id}/not-mine", status_code=204)
def not_mine(
    mentee_id: int,
    proctor: Proctor = Depends(current_proctor),
    session: Session = Depends(get_session),
) -> Response:
    mentee = _mentee_or_404(session, proctor.id, mentee_id)
    # Only a sharing match is visible to the proctor; answering differently for a
    # linked-but-private student would reveal that an account exists.
    person = sharing_person(session, mentee)
    if person is None:
        raise HTTPException(status_code=409, detail=NO_LINK)
    # Matched through a USN they only typed (no department contact): drop that typed
    # USN too, so the real student can claim it. Same transaction as the block.
    if not session.scalar(select(exists().where(PersonContact.person_id == person.id))):
        session.execute(delete(StudentUsn).where(StudentUsn.person_id == person.id))
    session.add(ProctorBlock(proctor_id=proctor.id, person_id=person.id))
    try:
        session.commit()
    except IntegrityError:
        # A concurrent "Not my mentee" already wrote this block; the outcome is the same.
        session.rollback()
        if session.get(ProctorBlock, (proctor.id, person.id)) is None:
            raise
    return Response(status_code=204)


class ProctorSummary(BaseModel):
    id: int
    name: str
    email: str
    mentees: int


def _cse_proctors():
    return select(Proctor).join(Branch, Branch.id == Proctor.branch_id).where(Branch.code == BRANCH)


def _proctor_or_404(session: Session, proctor_id: int) -> Proctor:
    proctor = session.scalar(_cse_proctors().where(Proctor.id == proctor_id))
    if proctor is None:
        raise HTTPException(status_code=404, detail="Proctor not found.")
    return proctor


@staff_router.get("", response_model=list[ProctorSummary])
def staff_proctors(
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[ProctorSummary]:
    rows = session.execute(
        select(Proctor, func.count(ProctorMentee.id))
        .join(Branch, Branch.id == Proctor.branch_id)
        .where(Branch.code == BRANCH)
        .outerjoin(ProctorMentee, ProctorMentee.proctor_id == Proctor.id)
        .group_by(Proctor.id)
        .order_by(Proctor.name, Proctor.id)
    ).all()
    return [ProctorSummary(id=p.id, name=p.name, email=p.email, mentees=n) for p, n in rows]


@staff_router.get("/{proctor_id}/view", response_model=list[StaffMenteeRow])
def staff_view(
    proctor_id: int,
    filter: MenteeFilter | None = None,
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[StaffMenteeRow]:
    proctor = _proctor_or_404(session, proctor_id)
    return staff_mentee_rows(session, proctor.id, filter)


@staff_router.get("/{proctor_id}/mentees/{mentee_id}", response_model=MenteeDetail)
def staff_mentee(
    proctor_id: int,
    mentee_id: int,
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> MenteeDetail:
    proctor = _proctor_or_404(session, proctor_id)
    return mentee_detail(session, _mentee_or_404(session, proctor.id, mentee_id))


NO_TYPED_USN = "No typed USN to release."


@staff_router.post("/{proctor_id}/mentees/{mentee_id}/release-usn", status_code=204)
def staff_release_usn(
    proctor_id: int,
    mentee_id: int,
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    proctor = _proctor_or_404(session, proctor_id)
    mentee = _mentee_or_404(session, proctor.id, mentee_id)
    person = typed_usn_person(session, mentee)
    if person is None:
        raise HTTPException(status_code=409, detail=NO_TYPED_USN)
    session.execute(delete(StudentUsn).where(StudentUsn.person_id == person.id))
    session.commit()
    return Response(status_code=204)


class BlockOut(BaseModel):
    """A student this proctor said isn't theirs. No USN or email, only the name staff already see."""

    person_id: int
    display_name: str


@staff_router.get("/{proctor_id}/blocks", response_model=list[BlockOut])
def staff_blocks(
    proctor_id: int,
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[BlockOut]:
    proctor = _proctor_or_404(session, proctor_id)
    rows = session.execute(
        select(Person.id, Person.display_name)
        .join(ProctorBlock, ProctorBlock.person_id == Person.id)
        .where(ProctorBlock.proctor_id == proctor.id)
        .order_by(Person.display_name, Person.id)
    ).all()
    return [BlockOut(person_id=pid, display_name=name) for pid, name in rows]


@staff_router.delete("/{proctor_id}/blocks/{person_id}", status_code=204)
def staff_clear_block(
    proctor_id: int,
    person_id: int,
    _: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    _proctor_or_404(session, proctor_id)
    block = session.get(ProctorBlock, (proctor_id, person_id))
    if block is None:
        raise HTTPException(status_code=404, detail="Block not found.")
    session.delete(block)
    session.commit()
    return Response(status_code=204)
