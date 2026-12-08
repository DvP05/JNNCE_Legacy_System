from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_session
from app.explore.constellation import constellation_for_branch
from app.explore.river import river_for_branch
from app.explore.schemas import ConstellationResult, RiverResult

router = APIRouter(prefix="/api")


@router.get("/branches/{code}/river", response_model=RiverResult)
def get_river(
    code: str, role_key: str | None = None, session: Session = Depends(get_session)
):
    try:
        return river_for_branch(session, code, role_key)
    except LookupError:
        raise HTTPException(status_code=404, detail="unknown branch or role")


@router.get("/branches/{code}/constellation", response_model=ConstellationResult)
def get_constellation(code: str, session: Session = Depends(get_session)):
    try:
        return constellation_for_branch(session, code)
    except LookupError:
        raise HTTPException(status_code=404, detail="unknown branch")
