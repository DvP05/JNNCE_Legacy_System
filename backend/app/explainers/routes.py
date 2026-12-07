from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account, current_staff
from app.db import get_session
from app.explainers import service
from app.explainers.schemas import (
    ExplainerIn,
    MyExplainerOut,
    RoleOption,
    StaffExplainerOut,
)
from app.models import Account, ExplainerStatus

router = APIRouter(prefix="/api")


def _fail(e: service.ExplainerError) -> HTTPException:
    return HTTPException(status_code=e.status, detail=e.detail)


def _mine_out(ex, role) -> MyExplainerOut:
    return MyExplainerOut(
        id=ex.id, role_key=role.key, role_name=role.name, body=ex.body,
        status=ex.status, created_at=ex.created_at, decided_at=ex.decided_at,
    )


@router.get("/me/explainer-roles", response_model=list[RoleOption])
def explainer_roles(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> list[RoleOption]:
    return [RoleOption(role_key=k, role_name=n) for k, n in service.writable_roles(session, account)]


@router.get("/me/explainers", response_model=list[MyExplainerOut])
def my_explainers(
    account: Account = Depends(current_account), session: Session = Depends(get_session)
) -> list[MyExplainerOut]:
    return [_mine_out(ex, role) for ex, role in service.mine(session, account)]


@router.post("/me/explainers", status_code=201, response_model=MyExplainerOut)
def write(
    body: ExplainerIn,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> MyExplainerOut:
    try:
        row = service.create(session, account, body.role_key, body.body)
    except service.ExplainerError as e:
        session.rollback()
        raise _fail(e)
    role = next(r for ex, r in service.mine(session, account) if ex.id == row.id)
    out = _mine_out(row, role)
    session.commit()
    return out


@router.delete("/me/explainers/{explainer_id}", status_code=204)
def remove(
    explainer_id: int,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> Response:
    try:
        service.delete_own(session, account, explainer_id)
    except service.ExplainerError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return Response(status_code=204)


@router.get("/staff/explainers", response_model=list[StaffExplainerOut])
def staff_list(
    status: ExplainerStatus | None = ExplainerStatus.pending,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> list[dict]:
    return service.staff_list(session, status)


def _decide(explainer_id: int, status: ExplainerStatus, staff: Account, session: Session) -> dict:
    try:
        service.decide(session, staff, explainer_id, status)
    except service.ExplainerError as e:
        session.rollback()
        raise _fail(e)
    session.commit()
    return {"id": explainer_id, "status": status.value}


@router.post("/staff/explainers/{explainer_id}/publish")
def publish(
    explainer_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> dict:
    return _decide(explainer_id, ExplainerStatus.published, staff, session)


@router.post("/staff/explainers/{explainer_id}/reject")
def reject(
    explainer_id: int,
    staff: Account = Depends(current_staff),
    session: Session = Depends(get_session),
) -> dict:
    return _decide(explainer_id, ExplainerStatus.rejected, staff, session)
