from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth.deps import current_account, current_staff
from app.claims import service
from app.claims.schemas import ClaimConfirm, ClaimLinkOut, ClaimPreviewOut, TokenIn
from app.db import get_session
from app.models import Account
from app.profile.schemas import PersonOut, person_out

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
        url, expires_at = service.issue_claim_link(session, staff, person_id)
    except service.ClaimError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return ClaimLinkOut(url=url, expires_at=expires_at)


@router.post("/claim/preview", response_model=ClaimPreviewOut)
def preview(
    body: TokenIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ClaimPreviewOut:
    try:
        return ClaimPreviewOut(**service.preview(session, body.token))
    except service.ClaimError as e:
        raise _fail(e)


@router.post("/claim/confirm", status_code=201, response_model=PersonOut)
def confirm(
    body: ClaimConfirm,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> PersonOut:
    try:
        person = service.confirm(
            session, account, body.token, body.visibility, body.consent_public_listing
        )
    except service.ClaimError as e:
        session.rollback()
        raise _fail(e)
    out = person_out(session, person)
    session.commit()
    return out
