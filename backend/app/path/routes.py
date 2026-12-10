from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.db import get_session
from app.models import Account
from app.path import gap_radar as radar
from app.path import roadmap as rm
from app.path import sharing as sh
from app.path.schemas import (
    GapRadarResult,
    MoveBody,
    RoadmapCreate,
    RoadmapPatch,
    RoadmapStepOut,
    ShareBody,
    ShareStateOut,
    TargetBody,
)
from app.path.students import PathError, require_path_writer, require_student
from app.pathway.schemas import RoleSummary

router = APIRouter(prefix="/api/me/path")
me_router = APIRouter(prefix="/api/me")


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


@me_router.get("/roadmap", response_model=list[RoadmapStepOut])
def get_roadmap(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> list[RoadmapStepOut]:
    try:
        person = require_student(session, account)
    except PathError as e:
        raise _http(e) from e
    return [rm.step_out(s) for s in rm.list_steps(session, person.id)]


@me_router.post("/roadmap", response_model=RoadmapStepOut, status_code=201)
def post_roadmap(
    body: RoadmapCreate,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> RoadmapStepOut:
    try:
        person = require_path_writer(session, account)
        step = rm.add_step(session, person, body)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    out = rm.step_out(step)
    session.commit()
    return out


@me_router.patch("/roadmap/{step_id}", response_model=RoadmapStepOut)
def patch_roadmap(
    step_id: int,
    body: RoadmapPatch,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> RoadmapStepOut:
    try:
        person = require_path_writer(session, account)
        step = rm.patch_step(session, person, step_id, body)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    out = rm.step_out(step)
    session.commit()
    return out


@me_router.post("/roadmap/{step_id}/move", response_model=list[RoadmapStepOut])
def move_roadmap(
    step_id: int,
    body: MoveBody,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> list[RoadmapStepOut]:
    try:
        person = require_path_writer(session, account)
        rm.move_step(session, person, step_id, body.direction)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    session.commit()
    return [rm.step_out(s) for s in rm.list_steps(session, person.id)]


@me_router.delete("/roadmap/{step_id}", status_code=204)
def delete_roadmap(
    step_id: int,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        person = require_path_writer(session, account)
        rm.delete_step(session, person, step_id)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    session.commit()
    return Response(status_code=204)


@me_router.get("/share", response_model=ShareStateOut)
def get_share(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ShareStateOut:
    try:
        person = require_student(session, account)
    except PathError as e:
        raise _http(e) from e
    return sh.share_state(session, person)


@me_router.put("/share", response_model=ShareStateOut)
def put_share(
    body: ShareBody,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> ShareStateOut:
    try:
        person = require_path_writer(session, account)
        sh.set_sharing(session, account, person, body.sharing, body.usn)
    except PathError as e:
        session.rollback()
        raise _http(e) from e
    out = sh.share_state(session, person)
    session.commit()
    return out
