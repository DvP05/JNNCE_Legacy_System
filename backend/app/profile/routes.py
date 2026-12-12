from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import session as auth_session
from app.auth.deps import current_account
from app.db import get_session
from app.config import settings
from app.growth.alumni import is_alumnus
from app.models import (
    Account,
    Entity,
    Person,
    RoleExplainer,
    StudentTarget,
    TimeCapsuleLetter,
    Vouch,
)
from app.path.roadmap import list_steps, step_out
from app.path.schemas import RoadmapStepOut
from app.path.sharing import usn_known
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


class AccountExport(BaseModel):
    email: str
    role: str
    created_at: datetime
    last_login_at: datetime | None = None
    adult_attested_at: datetime | None = None


class ExplainerExport(BaseModel):
    role_name: str
    body: str
    status: str
    created_at: datetime
    decided_at: datetime | None


class VouchGivenExport(BaseModel):
    vouchee_display_name: str
    created_at: datetime
    withdrawn_at: datetime | None


class VouchReceivedExport(BaseModel):
    created_at: datetime
    withdrawn_at: datetime | None


class TargetExport(BaseModel):
    role_key: str
    role_name: str
    updated_at: datetime


class LetterExport(BaseModel):
    role_name: str
    open_semester: int
    body: str
    status: str
    created_at: datetime
    decided_at: datetime | None


class CardExport(BaseModel):
    enabled: bool
    url: str | None = None


class ExportOut(BaseModel):
    account: AccountExport
    person: PersonOut | None
    events: list[EventOut]
    consents: list[ConsentOut]
    explainers: list[ExplainerExport]
    vouches_given: list[VouchGivenExport]
    vouches_received: list[VouchReceivedExport]
    target: TargetExport | None = None
    roadmap: list[RoadmapStepOut] = []
    usn_linked: bool = False
    letters: list[LetterExport] = []
    card: CardExport = CardExport(enabled=False)


@router.get("/export", response_model=ExportOut)
def export(
    response: Response,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ExportOut:
    person = session.get(Person, account.person_id) if account.person_id else None
    events = (
        [service.event_out(session, ev) for ev in service.list_events(session, account)]
        if person
        else []
    )
    explainers: list[ExplainerExport] = []
    given: list[VouchGivenExport] = []
    received: list[VouchReceivedExport] = []
    target_out: TargetExport | None = None
    roadmap_out: list[RoadmapStepOut] = []
    linked = False
    letters_out: list[LetterExport] = []
    card_out = CardExport(enabled=False)
    if person:
        tgt = session.get(StudentTarget, person.id)
        role = session.get(Entity, tgt.role_entity_id) if tgt else None
        if tgt is not None and role is not None:
            target_out = TargetExport(
                role_key=role.key, role_name=role.name, updated_at=tgt.updated_at
            )
        roadmap_out = [step_out(s) for s in list_steps(session, person.id)]
        linked = usn_known(session, person.id)
        explainers = [
            ExplainerExport(
                role_name=role.name, body=ex.body, status=ex.status.value,
                created_at=ex.created_at, decided_at=ex.decided_at,
            )
            for ex, role in session.execute(
                select(RoleExplainer, Entity)
                .join(Entity, Entity.id == RoleExplainer.role_entity_id)
                .where(RoleExplainer.author_person_id == person.id)
                .order_by(RoleExplainer.created_at, RoleExplainer.id)
            ).all()
        ]
        letters_out = [
            LetterExport(
                role_name=role.name, open_semester=lt.open_semester, body=lt.body,
                status=lt.status.value, created_at=lt.created_at, decided_at=lt.decided_at,
            )
            for lt, role in session.execute(
                select(TimeCapsuleLetter, Entity)
                .join(Entity, Entity.id == TimeCapsuleLetter.role_entity_id)
                .where(TimeCapsuleLetter.author_person_id == person.id)
                .order_by(TimeCapsuleLetter.created_at, TimeCapsuleLetter.id)
            ).all()
        ]
        # The owner's own link, only while the card is live (never a stale slug).
        on = person.card_enabled and is_alumnus(session, person)
        card_out = CardExport(
            enabled=on,
            url=f"{settings.public_base_url}/card/{person.card_slug}"
            if on and person.card_slug
            else None,
        )
        given = [
            VouchGivenExport(
                vouchee_display_name=name, created_at=v.created_at, withdrawn_at=v.withdrawn_at
            )
            for v, name in session.execute(
                select(Vouch, Person.display_name)
                .join(Person, Person.id == Vouch.vouchee_person_id)
                .where(Vouch.voucher_person_id == person.id)
                .order_by(Vouch.created_at, Vouch.id)
            ).all()
        ]
        received = [
            VouchReceivedExport(created_at=v.created_at, withdrawn_at=v.withdrawn_at)
            for v in session.scalars(
                select(Vouch)
                .where(Vouch.vouchee_person_id == person.id)
                .order_by(Vouch.created_at, Vouch.id)
            ).all()
        ]
    response.headers["Content-Disposition"] = 'attachment; filename="legacy-export.json"'
    return ExportOut(
        account=AccountExport(
            email=account.email, role=account.role.value,
            created_at=account.created_at,
            last_login_at=account.last_login_at,
            adult_attested_at=account.adult_attested_at,
        ),
        person=person_out(session, person) if person else None,
        events=events,
        consents=[
            ConsentOut.model_validate(c, from_attributes=True)
            for c in service.list_consents(session, account)
        ],
        explainers=explainers,
        vouches_given=given,
        vouches_received=received,
        target=target_out,
        roadmap=roadmap_out,
        usn_linked=linked,
        letters=letters_out,
        card=card_out,
    )


class EraseIn(BaseModel):
    confirm: str


@router.delete("", status_code=204)
def erase(
    body: EraseIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        service.erase_account(session, account, body.confirm)
    except service.ProfileError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    response = Response(status_code=204)
    response.delete_cookie(auth_session.COOKIE_NAME, path="/")
    return response
