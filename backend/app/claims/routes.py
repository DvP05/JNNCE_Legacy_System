from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account, current_staff
from app.claims import service
from app.claims.schemas import (
    ClaimConfirmIn,
    ClaimConfirmOut,
    ClaimLinkOut,
    ClaimPreviewOut,
    ClaimRequestOut,
    TokenIn,
)
from app.db import get_session
from app.models import Account, ClaimStatus, LinkSendMode
from app.profile.schemas import person_out
from app.ratelimit import CLAIM_PER_IP, client_ip, rate_limited

router = APIRouter(prefix="/api")


def _fail(e: service.ClaimError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


@router.post("/staff/people/{person_id}/claim-link", status_code=201, response_model=ClaimLinkOut)
def issue_link(
    person_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> ClaimLinkOut:
    try:
        url, expires_at = service.issue_claim_link(
            session, staff, person_id, LinkSendMode.shared
        )
    except service.ClaimError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return ClaimLinkOut(url=url, expires_at=expires_at)


@router.post(
    "/claim/preview",
    response_model=ClaimPreviewOut,
    dependencies=[rate_limited(CLAIM_PER_IP, client_ip)],
)
def preview(
    body: TokenIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ClaimPreviewOut:
    try:
        return ClaimPreviewOut(**service.preview(session, body.token))
    except service.ClaimError as e:
        raise _fail(e)


@router.post(
    "/claim/confirm",
    status_code=201,
    response_model=ClaimConfirmOut,
    # every attempt, including a wrong USN, counts against the per-IP claim limit
    dependencies=[rate_limited(CLAIM_PER_IP, client_ip)],
)
def confirm(
    body: ClaimConfirmIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ClaimConfirmOut:
    try:
        outcome = service.confirm(
            session,
            account,
            body.token,
            body.visibility,
            body.consent_public_listing,
            body.usn,
        )
    except service.WrongUsn as e:
        session.rollback()
        service.record_wrong_usn(session, e.link_id)
        session.commit()
        raise _fail(e)
    except service.ClaimError as e:
        session.rollback()
        raise _fail(e)
    out = ClaimConfirmOut(status=outcome.status, person=person_out(session, outcome.person))
    session.commit()
    return out


@router.get("/staff/claims", response_model=list[ClaimRequestOut])
def list_claims(
    status: ClaimStatus = ClaimStatus.pending,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[ClaimRequestOut]:
    return [ClaimRequestOut(**row) for row in service.list_requests(session, status)]


def _decide(fn, claim_id: int, staff: Account, session: Session) -> Response:
    try:
        fn(session, staff, claim_id)
    except service.ClaimError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return Response(status_code=204)


@router.post("/staff/claims/{claim_id}/approve", status_code=204)
def approve(
    claim_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    return _decide(service.approve, claim_id, staff, session)


@router.post("/staff/claims/{claim_id}/reject", status_code=204)
def reject(
    claim_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    return _decide(service.reject, claim_id, staff, session)
