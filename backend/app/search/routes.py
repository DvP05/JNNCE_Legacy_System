from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE
from app.db import get_session
from app.models import EntityKind
from app.ratelimit import SEARCH_PER_IP, client_ip, rate_limited
from app.search import service
from app.search.schemas import SearchHit

router = APIRouter(prefix="/api")

_KINDS = {k.value for k in service.SEARCH_KINDS}


def _kind_list(raw: str | None) -> list[EntityKind]:
    if raw is None:
        return list(service.SEARCH_KINDS)
    parts = [p.strip() for p in raw.split(",") if p.strip()]
    if not parts or any(p not in _KINDS for p in parts):
        raise HTTPException(status_code=422, detail="invalid kinds")
    return [EntityKind(p) for p in dict.fromkeys(parts)]


@router.get(
    "/search", response_model=list[SearchHit], dependencies=[rate_limited(SEARCH_PER_IP, client_ip)]
)
def search(
    q: str = Query(...),
    branch_code: str = PILOT_BRANCH_CODE,
    kinds: str | None = None,
    limit: int = Query(10, ge=1, le=50),
    session: Session = Depends(get_session),
):
    q = q.strip()
    if not 1 <= len(q) <= 60:
        raise HTTPException(status_code=422, detail="q must be 1-60 characters")
    kind_list = _kind_list(kinds)
    try:
        return service.search(session, branch_code, q, kind_list, limit)
    except LookupError:
        raise HTTPException(status_code=404, detail="unknown branch")


@router.get(
    "/branches/{branch_code}/top-entities",
    response_model=list[SearchHit],
    dependencies=[rate_limited(SEARCH_PER_IP, client_ip)],
)
def top_entities(
    branch_code: str,
    kind: str = Query(...),
    limit: int = Query(20, ge=1, le=50),
    session: Session = Depends(get_session),
):
    if kind not in _KINDS:
        raise HTTPException(status_code=422, detail="invalid kind")
    try:
        return service.top_entities(session, branch_code, EntityKind(kind), limit)
    except LookupError:
        raise HTTPException(status_code=404, detail="unknown branch")
