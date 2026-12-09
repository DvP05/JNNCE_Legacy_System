from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import current_staff
from app.db import get_session
from app.models import Account
from app.pilot import stats

router = APIRouter(prefix="/api/staff")


@router.get("/pilot-stats", response_model=stats.PilotStats)
def pilot_stats(
    _staff: Account = Depends(current_staff), session: Session = Depends(get_session)
):
    return stats.pilot_stats(session)
