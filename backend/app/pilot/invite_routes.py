from dataclasses import asdict
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.deps import current_staff
from app.claims.service import ClaimError
from app.db import get_session
from app.models import Account
from app.pilot import invites
from app.pilot.import_routes import PILOT_BRANCH

router = APIRouter(prefix="/api/staff/invites")

State = invites.InviteState


class InviteRowOut(BaseModel):
    person_id: int
    display_name: str
    batch_year: int
    has_email: bool
    state: State
    invited_at: datetime | None
    attempts: int
    last_error: str | None


class SendBody(BaseModel):
    person_ids: Annotated[list[int], Field(max_length=2000)]


@router.get("", response_model=list[InviteRowOut])
def list_(
    batch_year: int | None = None,
    state: State | None = None,
    _staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
):
    return [asdict(r) for r in invites.list_invites(session, PILOT_BRANCH, batch_year, state)]


@router.post("/send")
def send(
    body: SendBody,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> dict:
    try:
        out = invites.queue_invites(session, staff, body.person_ids)
    except Exception:
        session.rollback()
        raise
    session.commit()
    return out


@router.get("/export.csv")
def export_csv(
    batch_year: int | None = Query(default=None),
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    try:
        data = invites.export_links_csv(session, staff, PILOT_BRANCH, batch_year)
    except Exception:
        session.rollback()
        raise
    session.commit()
    name = f"claim-links-{batch_year if batch_year is not None else 'all'}.csv"
    return Response(
        content=data,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{name}"'},
    )


@router.post("/{person_id}/shared-link")
def shared_link(
    person_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> dict:
    try:
        url = invites.shared_link(session, staff, person_id)
    except ClaimError as e:
        session.rollback()
        raise HTTPException(status_code=e.status, detail=e.detail)
    session.commit()
    return {"url": url}
