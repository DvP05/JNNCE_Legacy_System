import logging

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel, EmailStr
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from app.auth import session as auth_session
from app.auth import tokens
from app.auth.deps import current_account, effective_role
from app.auth.email import EmailSender, get_email_sender
from app.config import settings
from app.db import get_session
from app.models import Account, AccountRole, Person
from app.ratelimit import LOGIN_PER_EMAIL, LOGIN_PER_IP, client_ip, enforce, rate_limited
from app.path.students import is_student
from app.proctor.matching import proctor_for_email
from app.profile.schemas import PersonOut, person_out
from app.profile.service import claim_pending

router = APIRouter(prefix="/api")


class RequestLink(BaseModel):
    email: EmailStr


class AccountOut(BaseModel):
    email: str
    role: AccountRole


class MeOut(BaseModel):
    account: AccountOut
    person: PersonOut | None
    claim_pending: bool = False
    is_student: bool = False
    is_proctor: bool = False


@router.post(
    "/auth/request-link",
    status_code=202,
    dependencies=[rate_limited(LOGIN_PER_IP, client_ip)],
)
def request_link(
    body: RequestLink,
    session: Session = Depends(get_session),
    sender: EmailSender = Depends(get_email_sender),
) -> dict[str, str]:
    email = tokens.normalize_email(body.email)
    enforce(LOGIN_PER_EMAIL, email)
    raw = tokens.issue_token(session, email)
    if raw is not None:
        link = f"{settings.public_base_url}/auth/verify#token={raw}"
        try:
            sender.send(
                email,
                "Your JNNCE Legacy sign-in link",
                f"Sign in to JNNCE Legacy: {link}\n\nThis link expires in 15 minutes.\n",
            )
        except Exception as exc:
            # Keep the response constant so delivery failures reveal nothing.
            logging.getLogger("app.email").error(
                "sign-in email delivery failed: %s", type(exc).__name__
            )
    return {"status": "sent"}


class VerifyBody(BaseModel):
    token: str


def _mask(email: str) -> str:
    local, _, domain = email.partition("@")
    return f"{local[0] if len(local) > 1 else ''}{'***' if len(local) > 1 else '*'}@{domain}"


@router.post("/auth/preview")
def preview(body: VerifyBody, session: Session = Depends(get_session)):
    email = tokens.peek_token(session, body.token)
    if email is None:
        return JSONResponse({"detail": "link invalid or expired"}, status_code=400)
    return {"email_masked": _mask(email)}


@router.post("/auth/verify")
def verify(body: VerifyBody, session: Session = Depends(get_session)):
    try:
        email = tokens.consume_token(session, body.token)
    except tokens.InvalidToken:
        return JSONResponse({"detail": "link invalid or expired"}, status_code=400)
    admins = {e.strip().lower() for e in settings.admin_emails}
    role = AccountRole.staff if email in admins else AccountRole.member
    session.execute(
        pg_insert(Account)
        .values(email=email, role=role)
        .on_conflict_do_nothing(index_elements=[func.lower(Account.email)])
    )
    account = session.scalar(select(Account).where(func.lower(Account.email) == email))
    account.last_login_at = tokens.utcnow()
    session.commit()
    response = JSONResponse({"redirect": "/me"})
    response.set_cookie(
        auth_session.COOKIE_NAME,
        auth_session.encode(account.id),
        max_age=auth_session.MAX_AGE,
        httponly=True,
        samesite="lax",
        secure=settings.cookie_secure,
        path="/",
    )
    return response


@router.post("/auth/logout", status_code=204)
def logout() -> Response:
    response = Response(status_code=204)
    response.delete_cookie(auth_session.COOKIE_NAME, path="/")
    return response


@router.get("/me", response_model=MeOut)
def me(
    account: Account = Depends(current_account),
    session: Session = Depends(get_session),
) -> MeOut:
    person = session.get(Person, account.person_id) if account.person_id else None
    return MeOut(
        account=AccountOut(email=account.email, role=effective_role(account)),
        person=person_out(session, person) if person else None,
        claim_pending=claim_pending(session, person.id) if person else False,
        is_student=is_student(person) if person else False,
        is_proctor=proctor_for_email(session, account.email) is not None,
    )
