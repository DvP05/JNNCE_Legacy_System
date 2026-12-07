from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.auth import session as auth_session
from app.db import get_session
from app.models import Account, AccountRole


def optional_account(
    request: Request, session: Session = Depends(get_session)
) -> Account | None:
    cookie = request.cookies.get(auth_session.COOKIE_NAME)
    if not cookie:
        return None
    aid = auth_session.decode(cookie)
    if aid is None:
        return None
    return session.get(Account, aid)


def current_account(account: Account | None = Depends(optional_account)) -> Account:
    if account is None:
        raise HTTPException(status_code=401, detail="not signed in")
    return account


def current_staff(account: Account = Depends(current_account)) -> Account:
    if account.role != AccountRole.staff:
        raise HTTPException(status_code=403, detail="staff only")
    return account
