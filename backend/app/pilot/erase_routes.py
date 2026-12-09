from fastapi import APIRouter, Depends, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.auth.deps import current_staff
from app.db import get_session
from app.models import Account
from app.pilot import erase

router = APIRouter(prefix="/api/staff/people")


class EraseBody(BaseModel):
    confirm: str = Field(max_length=200)


@router.post("/{person_id}/erase", status_code=204)
def erase_person(
    person_id: int,
    body: EraseBody,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> Response:
    erase.erase_imported_person(session, staff, person_id, body.confirm)
    return Response(status_code=204)
