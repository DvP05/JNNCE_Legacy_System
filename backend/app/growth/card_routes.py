from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy.orm import Session

from app.auth.deps import current_account
from app.db import get_session
from app.growth import cards
from app.growth.schemas import CardEnabledBody, CardOut, MyCardOut
from app.models import Account
from app.path.students import PathError
from app.ratelimit import CARD_PER_IP, client_ip, rate_limited

router = APIRouter(prefix="/api/cards")
me_router = APIRouter(prefix="/api/me")


@router.get("/{slug}", response_model=CardOut, dependencies=[rate_limited(CARD_PER_IP, client_ip)])
def get_card(
    slug: str, response: Response, session: Session = Depends(get_session)
) -> CardOut:
    try:
        out = cards.public_card(session, slug)
    except LookupError:
        raise HTTPException(status_code=404, detail="Card not found.") from None
    response.headers["Cache-Control"] = "no-store"  # a turned-off card must go dark at once
    return out


@me_router.get("/card", response_model=MyCardOut)
def get_my_card(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> MyCardOut:
    try:
        out = cards.my_card(session, account)
    except PathError as e:
        session.rollback()
        raise HTTPException(status_code=e.status, detail=e.detail) from e
    session.commit()  # the first view of an eligible card issues its slug
    return out


@me_router.put("/card", response_model=MyCardOut)
def put_my_card(
    body: CardEnabledBody,
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> MyCardOut:
    try:
        out = cards.set_card_enabled(session, account, body.enabled)
    except PathError as e:
        session.rollback()
        raise HTTPException(status_code=e.status, detail=e.detail) from e
    session.commit()
    return out
