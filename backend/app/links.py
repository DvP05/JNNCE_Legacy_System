"""Single-use, expiring links (vouch / claim). Only the SHA-256 of the token is stored."""

import hashlib
import secrets
from datetime import timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.auth import tokens
from app.models import LinkPurpose, LinkSendMode, SingleUseLink


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def issue(
    session: Session,
    purpose: LinkPurpose,
    person_id: int,
    created_by_account_id: int | None,
    ttl: timedelta,
    send_mode: LinkSendMode | None = None,
) -> str:
    raw = secrets.token_urlsafe(32)
    now = tokens.utcnow()
    session.add(
        SingleUseLink(
            purpose=purpose,
            token_hash=_hash(raw),
            person_id=person_id,
            created_by_account_id=created_by_account_id,
            created_at=now,
            expires_at=now + ttl,
            send_mode=send_mode,
        )
    )
    session.flush()
    return raw


def peek(session: Session, purpose: LinkPurpose, raw: str) -> SingleUseLink | None:
    """The link if unused and unexpired, without consuming it."""
    return session.scalar(
        select(SingleUseLink).where(
            SingleUseLink.token_hash == _hash(raw),
            SingleUseLink.purpose == purpose,
            SingleUseLink.used_at.is_(None),
            SingleUseLink.expires_at > tokens.utcnow(),
        )
    )


def consume(
    session: Session, purpose: LinkPurpose, raw: str, account_id: int
) -> SingleUseLink | None:
    """Atomically mark the link used; None if it was invalid, used or expired.

    Does not commit: the caller commits together with whatever the link authorised.
    """
    now = tokens.utcnow()
    return session.execute(
        update(SingleUseLink)
        .where(
            SingleUseLink.token_hash == _hash(raw),
            SingleUseLink.purpose == purpose,
            SingleUseLink.used_at.is_(None),
            SingleUseLink.expires_at > now,
        )
        .values(used_at=now, used_by_account_id=account_id)
        .returning(SingleUseLink)
    ).scalar_one_or_none()
