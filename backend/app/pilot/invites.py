"""Alumni invites: queue, list, export, and the throttled outbox drain."""

import csv
import io
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal

from sqlalchemy import func, select, text, update
from sqlalchemy.orm import Session

from app import links
from app.claims import service as claim_service
from app.claims.service import CLAIM_TTL, ClaimError
from app.config import settings
from app.auth.email import EmailSender
from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    InviteOutbox,
    LinkPurpose,
    LinkSendMode,
    OutboxStatus,
    Person,
    PersonContact,
    PersonOrigin,
    SingleUseLink,
)
from app.auth import tokens

InviteState = Literal["not_invited", "queued", "invited", "failed", "pending", "claimed"]

DRAIN_LOCK_KEY = 424242
SUBJECT = "Your JNNCE Legacy record is ready to claim"
SUPERSEDED = "superseded by a newer invite"
NOT_CLAIMABLE = "no longer claimable"

BODY = (
    "Hi {name},\n\n"
    "JNNCE's CSE (Data Science) department has added your record (batch {batch_year}) to JNNCE Legacy, "
    "where juniors see the paths seniors took.\n\n"
    "Claim it to check the details, fix anything wrong and choose whether your name is shown. "
    "Until you do, you only count in anonymous totals.\n\n"
    "{link}\n\n"
    "The link works once and expires in {days} days. If this isn't you, ignore this email."
)


@dataclass
class InviteRow:
    person_id: int
    display_name: str
    batch_year: int
    has_email: bool
    state: InviteState
    invited_at: datetime | None
    attempts: int
    last_error: str | None


def _people(session: Session, branch_code: str, batch_year: int | None):
    q = (
        select(Person, PersonContact)
        .join(PersonContact, PersonContact.person_id == Person.id)
        .join(Branch, Branch.id == Person.branch_id)
        .where(Branch.code == branch_code, Person.origin == PersonOrigin.import_)
        .order_by(Person.display_name, Person.id)
    )
    if batch_year is not None:
        q = q.where(Person.batch_year == batch_year)
    return session.execute(q).all()


def list_invites(
    session: Session, branch_code: str, batch_year: int | None, state: InviteState | None
) -> list[InviteRow]:
    people = _people(session, branch_code, batch_year)
    ids = [p.id for p, _ in people]
    latest: dict[int, InviteOutbox] = {}
    pending: set[int] = set()
    if ids:
        for ob in session.scalars(
            select(InviteOutbox).where(InviteOutbox.person_id.in_(ids)).order_by(InviteOutbox.id)
        ):
            latest[ob.person_id] = ob
        pending = set(
            session.scalars(
                select(ClaimRequest.person_id).where(
                    ClaimRequest.person_id.in_(ids), ClaimRequest.status == ClaimStatus.pending
                )
            )
        )
    out: list[InviteRow] = []
    for p, contact in people:
        ob = latest.get(p.id)
        if p.claimed:
            st: InviteState = "claimed"
        elif p.id in pending:
            st = "pending"
        elif ob is None:
            st = "not_invited"
        elif ob.status == OutboxStatus.queued:
            st = "queued"
        elif ob.status == OutboxStatus.sent:
            st = "invited"
        else:
            st = "failed"
        if state is not None and st != state:
            continue
        out.append(
            InviteRow(
                person_id=p.id,
                display_name=p.display_name,
                batch_year=p.batch_year,
                has_email=bool(contact.email),
                state=st,
                invited_at=ob.sent_at if ob is not None and ob.status == OutboxStatus.sent else None,
                attempts=ob.attempts if ob is not None else 0,
                last_error=ob.last_error if ob is not None else None,
            )
        )
    return out


def _void_old_links(session: Session, person_id: int, mode: LinkSendMode) -> None:
    session.execute(
        update(SingleUseLink)
        .where(
            SingleUseLink.person_id == person_id,
            SingleUseLink.purpose == LinkPurpose.claim,
            SingleUseLink.send_mode == mode,
            SingleUseLink.used_at.is_(None),
            SingleUseLink.expires_at > tokens.utcnow(),
        )
        .values(expires_at=tokens.utcnow())
    )


def queue_invites(session: Session, staff: Account, person_ids: list[int]) -> dict:
    counts = {"queued": 0, "skipped_no_email": 0, "skipped_claimed": 0}
    for pid in dict.fromkeys(person_ids):
        person = session.scalar(select(Person).where(Person.id == pid).with_for_update())
        if person is None or not _still_claimable(session, person):
            counts["skipped_claimed"] += 1  # claimed, pending claim or account attached
            continue
        contact = session.get(PersonContact, pid)
        if contact is None or not contact.email:
            counts["skipped_no_email"] += 1
            continue
        _void_old_links(session, pid, LinkSendMode.email)
        try:
            url, _ = claim_service.issue_claim_link(session, staff, pid, LinkSendMode.email)
        except ClaimError:
            counts["skipped_claimed"] += 1
            continue
        session.execute(
            update(InviteOutbox)
            .where(InviteOutbox.person_id == pid, InviteOutbox.status == OutboxStatus.queued)
            .values(status=OutboxStatus.failed, last_error=SUPERSEDED, link_url="")
        )
        session.add(
            InviteOutbox(
                person_id=pid, to_email=contact.email, link_url=url, status=OutboxStatus.queued
            )
        )
        counts["queued"] += 1
    session.flush()
    return counts


def shared_link(session: Session, staff: Account, person_id: int) -> str:
    person = session.get(Person, person_id)
    if person is not None and person.claimed:
        raise ClaimError(422, "only unclaimed pre-loaded records can be claimed")
    url, _ = claim_service.issue_claim_link(session, staff, person_id, LinkSendMode.shared)
    return url


def export_links_csv(
    session: Session, staff: Account, branch_code: str, batch_year: int | None
) -> str:
    buf = io.StringIO()
    w = csv.writer(buf, lineterminator="\r\n")
    w.writerow(["name", "batch_year", "link"])
    pending = set(
        session.scalars(
            select(ClaimRequest.person_id).where(ClaimRequest.status == ClaimStatus.pending)
        )
    )
    for p, _contact in _people(session, branch_code, batch_year):
        if p.claimed or p.id in pending:
            continue
        try:
            url = shared_link(session, staff, p.id)
        except ClaimError:
            continue
        w.writerow([_safe_cell(p.display_name), p.batch_year, url])
    return buf.getvalue()


def _safe_cell(v: str) -> str:
    """Stop spreadsheet formula injection from imported names."""
    return "'" + v if v[:1] in ("=", "+", "-", "@", "\t", "\r") else v


def _start_of_day(now: datetime) -> datetime:
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _still_claimable(session: Session, person: Person | None) -> bool:
    if person is None or person.claimed:
        return False
    if not claim_service._claimable(session, person):
        return False
    return not session.scalar(
        select(ClaimRequest.id).where(
            ClaimRequest.person_id == person.id, ClaimRequest.status == ClaimStatus.pending
        )
    )


def drain_outbox(session: Session, sender: EmailSender, now: datetime) -> int:
    """Send queued invites within the rate and daily cap. One drain at a time (xact lock).

    Commits (which releases the lock) before returning.
    """
    got = session.execute(
        text("SELECT pg_try_advisory_xact_lock(:k)"), {"k": DRAIN_LOCK_KEY}
    ).scalar()
    if not got:
        session.rollback()
        return 0
    # Note: the daily cap counts per UTC day (it resets at 05:30 IST).
    # A drain holds one transaction (advisory lock + row locks) while SMTP sends; that is
    # acceptable at pilot scale (at most rate-per-minute sends per drain).
    sent_col = InviteOutbox.sent_at
    sent_today = session.scalar(
        select(func.count()).select_from(InviteOutbox).where(
            InviteOutbox.status == OutboxStatus.sent, sent_col >= _start_of_day(now)
        )
    ) or 0
    sent_minute = session.scalar(
        select(func.count()).select_from(InviteOutbox).where(
            InviteOutbox.status == OutboxStatus.sent, sent_col > now - timedelta(seconds=60)
        )
    ) or 0
    budget = min(
        settings.invite_rate_per_minute - sent_minute, settings.invite_daily_cap - sent_today
    )
    sent = 0
    if budget > 0:
        rows = session.scalars(
            select(InviteOutbox)
            .where(InviteOutbox.status == OutboxStatus.queued)
            .order_by(InviteOutbox.created_at, InviteOutbox.id)
            .with_for_update(skip_locked=True)
        )
        for row in rows:
            if sent >= budget:
                break
            person = session.get(Person, row.person_id)
            if not _still_claimable(session, person):
                row.status = OutboxStatus.failed
                row.last_error = NOT_CLAIMABLE
                row.link_url = ""  # raw claim tokens are kept only while queued
                continue
            body = BODY.format(
                name=person.display_name,
                batch_year=person.batch_year,
                link=row.link_url,
                days=CLAIM_TTL.days,
            )
            try:
                sender.send(row.to_email, SUBJECT, body)
            except Exception as e:  # noqa: BLE001 - any send failure is recorded
                row.status = OutboxStatus.failed
                row.attempts += 1
                # Class name only: exception text from SMTP can contain the recipient address.
                row.last_error = f"send failed: {type(e).__name__}"[:500]
            else:
                row.status = OutboxStatus.sent
                row.sent_at = now
                sent += 1
            row.link_url = ""  # raw claim tokens are kept only while queued
    session.commit()
    return sent
