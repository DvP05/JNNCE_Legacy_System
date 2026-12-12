from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account, current_staff, optional_account
from app.db import get_session
from app.growth import letters
from app.growth.schemas import (
    LetterIn,
    LetterOut,
    LetterRoleOut,
    ReaderLettersOut,
    StaffLetterOut,
)
from app.models import Account, LetterStatus

router = APIRouter(prefix="/api")


def _fail(e: letters.LetterError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


def _out(row, role) -> LetterOut:
    return LetterOut(
        id=row.id, role_key=role.key, role_name=role.name,
        open_semester=row.open_semester, body=row.body,
        status=row.status.value, created_at=row.created_at,
    )


@router.get("/me/letters/roles", response_model=list[LetterRoleOut])
def letter_roles(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> list[LetterRoleOut]:
    return [LetterRoleOut(role_key=k, role_name=n) for k, n in letters.letter_roles(session, account)]


@router.get("/me/letters", response_model=list[LetterOut])
def my_letters(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> list[LetterOut]:
    return [_out(row, role) for row, role in letters.mine(session, account)]


@router.post("/me/letters", status_code=201, response_model=LetterOut)
def write(
    body: LetterIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> LetterOut:
    try:
        row = letters.create(session, account, body.role_key, body.open_semester, body.body)
    except letters.LetterError as e:
        session.rollback()
        raise _fail(e) from e
    role = next(r for lt, r in letters.mine(session, account) if lt.id == row.id)
    out = _out(row, role)
    session.commit()
    return out


@router.delete("/me/letters/{letter_id}", status_code=204)
def remove(
    letter_id: int,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        letters.delete_own(session, account, letter_id)
    except letters.LetterError as e:
        session.rollback()
        raise _fail(e) from e
    session.commit()
    return Response(status_code=204)


@router.get("/roles/{role_key}/letters", response_model=ReaderLettersOut)
def role_letters(
    role_key: str,
    response: Response,
    account: Account | None = Depends(optional_account),
    session: Session = Depends(get_session),
) -> ReaderLettersOut:
    try:
        out = letters.for_role(session, account, role_key)
    except LookupError:
        raise HTTPException(status_code=404, detail="Role not found.") from None
    response.headers["Cache-Control"] = "no-store"  # varies by who is signed in
    return out


@router.get("/staff/letters", response_model=list[StaffLetterOut])
def staff_list(
    status: LetterStatus | None = LetterStatus.pending,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[dict]:
    return letters.staff_list(session, status)


def _decide(letter_id: int, status: LetterStatus, staff: Account, session: Session) -> Response:
    try:
        letters.decide(session, staff, letter_id, status)
    except letters.LetterError as e:
        session.rollback()
        raise _fail(e) from e
    session.commit()
    return Response(status_code=204)


@router.post("/staff/letters/{letter_id}/publish", status_code=204)
def publish(
    letter_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    return _decide(letter_id, LetterStatus.published, staff, session)


@router.post("/staff/letters/{letter_id}/reject", status_code=204)
def reject(
    letter_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    return _decide(letter_id, LetterStatus.rejected, staff, session)
