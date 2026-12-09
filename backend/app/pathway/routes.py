from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.pathway import service
from app.pilot.stats import count_view
from app.pathway.schemas import PathwayResult, RoleSummary

router = APIRouter(prefix="/api")

_NOT_FOUND = "unknown branch or role"


@router.get("/branches/{branch_code}/roles", response_model=list[RoleSummary])
def get_roles(branch_code: str, session: Session = Depends(get_session)):
    try:
        return service.list_roles(session, branch_code)
    except LookupError:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)


@router.get(
    "/branches/{branch_code}/roles/{role_key}/pathway", response_model=PathwayResult
)
def get_pathway(
    branch_code: str,
    role_key: str,
    verified_only: bool = False,
    top_n: int = Query(10, ge=1, le=25),
    session: Session = Depends(get_session),
):
    try:
        result = service.role_pathway(
            session, branch_code, role_key, verified_only=verified_only, top_n=top_n
        )
    except LookupError:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
    count_view(session, "pathway")
    return result
