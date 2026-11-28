import hashlib
import secrets
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import LoginToken

TOKEN_TTL = timedelta(minutes=15)
RATE_LIMIT = timedelta(seconds=60)


class InvalidToken(Exception):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def normalize_email(email: str) -> str:
    return email.strip().lower()


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def issue_token(session: Session, email: str) -> str | None:
    email = normalize_email(email)
    now = utcnow()
    recent = session.scalar(
        select(LoginToken.id)
        .where(LoginToken.email == email, LoginToken.created_at > now - RATE_LIMIT)
        .limit(1)
    )
    if recent is not None:
        return None
    raw = secrets.token_urlsafe(32)
    session.add(
        LoginToken(
            email=email,
            token_hash=_hash(raw),
            created_at=now,
            expires_at=now + TOKEN_TTL,
        )
    )
    session.commit()
    return raw


def peek_token(session: Session, raw: str) -> str | None:
    """Return the email for a valid, unused, unexpired token without consuming it."""
    return session.scalar(
        select(LoginToken.email).where(
            LoginToken.token_hash == _hash(raw),
            LoginToken.used_at.is_(None),
            LoginToken.expires_at > utcnow(),
        )
    )


def consume_token(session: Session, raw: str) -> str:
    now = utcnow()
    email = session.execute(
        update(LoginToken)
        .where(
            LoginToken.token_hash == _hash(raw),
            LoginToken.used_at.is_(None),
            LoginToken.expires_at > now,
        )
        .values(used_at=now)
        .returning(LoginToken.email)
    ).scalar_one_or_none()
    session.commit()
    if email is None:
        raise InvalidToken
    return email
