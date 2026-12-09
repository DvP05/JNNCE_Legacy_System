from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account, current_staff
from app.db import get_session
from app.models import Account
from app.ratelimit import VOUCH_PER_IP, client_ip, rate_limited
from app.trust import service
from app.trust.schemas import (
    PreviewOut,
    StaffPersonOut,
    StatusOut,
    TokenIn,
    TrustOut,
    VouchGivenOut,
    VouchLinkOut,
)

router = APIRouter(prefix="/api")


def _fail(e: service.TrustError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


@router.get("/me/trust", response_model=TrustOut)
def trust(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> TrustOut:
    return TrustOut(**service.trust_status(session, account))


@router.post("/me/vouch-links", status_code=201, response_model=VouchLinkOut)
def create_link(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> VouchLinkOut:
    try:
        url, expires_at = service.create_vouch_link(session, account)
    except service.TrustError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return VouchLinkOut(url=url, expires_at=expires_at)


@router.post(
    "/vouch/preview",
    response_model=PreviewOut,
    dependencies=[rate_limited(VOUCH_PER_IP, client_ip)],
)
def preview(
    body: TokenIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> PreviewOut:
    try:
        return PreviewOut(**service.preview(session, body.token))
    except service.TrustError as e:
        raise _fail(e)


@router.post(
    "/vouch/confirm",
    status_code=201,
    response_model=StatusOut,
    dependencies=[rate_limited(VOUCH_PER_IP, client_ip)],
)
def confirm(
    body: TokenIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> StatusOut:
    try:
        service.confirm(session, account, body.token)
    except service.TrustError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return StatusOut(status="vouched")


@router.get("/me/vouches-given", response_model=list[VouchGivenOut])
def vouches_given(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> list[VouchGivenOut]:
    return [VouchGivenOut(**r) for r in service.vouches_given(session, account)]


@router.delete("/me/vouches-given/{vouch_id}", status_code=204)
def withdraw(
    vouch_id: int,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        service.withdraw(session, account, vouch_id)
    except service.TrustError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return Response(status_code=204)


@router.get("/staff/people", response_model=list[StaffPersonOut])
def staff_people(
    state: Literal["pending", "verified", "all"] = "pending",
    branch_code: str | None = None,
    _staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[StaffPersonOut]:
    try:
        return [StaffPersonOut(**r) for r in service.staff_people(session, state, branch_code)]
    except service.TrustError as e:
        raise _fail(e)


def _set_verified(session: Session, staff: Account, person_id: int, verified: bool):
    try:
        row = service.set_verified(session, staff, person_id, verified)
    except service.TrustError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return StaffPersonOut(**row)


@router.post("/staff/people/{person_id}/verify", response_model=StaffPersonOut)
def verify(
    person_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> StaffPersonOut:
    return _set_verified(session, staff, person_id, True)


@router.post("/staff/people/{person_id}/unverify", response_model=StaffPersonOut)
def unverify(
    person_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> StaffPersonOut:
    return _set_verified(session, staff, person_id, False)
