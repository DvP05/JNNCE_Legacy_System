from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.db import get_session
from app.models import Account
from app.profile import service
from app.profile.schemas import (
    ConsentOut,
    EventIn,
    EventOut,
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


@router.get("/events", response_model=list[EventOut])
def events(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> list[EventOut]:
    try:
        rows = service.list_events(session, account)
    except service.ProfileError as e:
        raise _fail(e)
    return [service.event_out(session, ev) for ev in rows]


@router.post("/events", status_code=201, response_model=EventOut)
def add_event(
    body: EventIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> EventOut:
    try:
        ev = service.create_event(session, account, body)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return service.event_out(session, ev)


@router.patch("/events/{event_id}", response_model=EventOut)
def replace_event(
    event_id: int,
    body: EventIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> EventOut:
    try:
        ev = service.replace_event(session, account, event_id, body)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return service.event_out(session, ev)


@router.delete("/events/{event_id}", status_code=204)
def remove_event(
    event_id: int,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        service.delete_event(session, account, event_id)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return Response(status_code=204)
