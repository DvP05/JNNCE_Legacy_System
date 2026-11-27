from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db import get_session
from app.twins import service
from app.twins.schemas import TwinQuery, TwinsResult

router = APIRouter(prefix="/api")

_NOT_FOUND = "unknown branch"


@router.post("/twins", response_model=TwinsResult)
def find_twins(q: TwinQuery, session: Session = Depends(get_session)):
    try:
        return service.path_twins(session, q)
    except LookupError:
        raise HTTPException(status_code=404, detail=_NOT_FOUND)
