from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.db import get_session
from app.models import Account
from app.profile import service
from app.profile.schemas import (
    ConsentOut,
    PersonOut,
    ProfileCreate,
    ProfilePatch,
    person_out,
)

router = APIRouter(prefix="/api/me")


def _fail(e: service.ProfileError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


@router.post("/profile", status_code=201, response_model=PersonOut)
def create(
    body: ProfileCreate,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> PersonOut:
    try:
        person = service.create_profile(session, account, body)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return person_out(session, person)


@router.patch("/profile", response_model=PersonOut)
def patch(
    body: ProfilePatch,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> PersonOut:
    try:
        person = service.update_profile(session, account, body)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return person_out(session, person)


@router.get("/consents", response_model=list[ConsentOut])
def consents(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> list[ConsentOut]:
    return [ConsentOut.model_validate(c, from_attributes=True) for c in service.list_consents(session, account)]
