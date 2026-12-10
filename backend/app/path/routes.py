from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.db import get_session
from app.models import Account
from app.path import gap_radar as radar
from app.path.schemas import GapRadarResult, TargetBody
from app.path.students import PathError, require_path_writer, require_student
from app.pathway.schemas import RoleSummary

router = APIRouter(prefix="/api/me/path")


def _http(e: PathError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


@router.get("", response_model=GapRadarResult)
def my_path(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> GapRadarResult:
    try:
        person = require_student(session, account)
    except PathError as e:
        raise _http(e) from e
    return radar.gap_radar(session, person)


@router.get("/roles", response_model=list[RoleSummary])
def target_roles(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> list[RoleSummary]:
    try:
        require_student(session, account)
    except PathError as e:
        raise _http(e) from e
    return radar.usable_target_roles(session)


@router.put("/target", status_code=204)
def put_target(
    body: TargetBody,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        person = require_path_writer(session, account)
        radar.set_target(session, person, body.role_key)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    session.commit()
    return Response(status_code=204)
