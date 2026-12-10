"""Privacy-safe pilot analytics: counts only, no IDs, IPs or cookies stored.

Both writers (view counts, last-seen touch) run in their own short
transaction on a fresh Session bound to the same engine. That keeps the
write durable even if the request later fails, and means it can never
commit a route's half-done work from the request session. Failures are
logged and swallowed: analytics must never break a request.
"""

import logging
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session
from sqlalchemy.orm.attributes import set_committed_value

from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    Consent,
    ConsentPurpose,
    DailyViewCount,
    InviteOutbox,
    OutboxStatus,
    Person,
    PersonOrigin,
    ProctorMentee,
    StudentTarget,
    Visibility,
)

log = logging.getLogger("app.stats")

Route = Literal["pathway", "twins"]


def _utc_today() -> date:
    return datetime.now(timezone.utc).date()


def _upsert_view(session: Session, route: str) -> None:
    with Session(bind=session.get_bind()) as own:
        stmt = insert(DailyViewCount).values(day=_utc_today(), route=route, count=1)
        own.execute(
            stmt.on_conflict_do_update(
                index_elements=["day", "route"],
                set_={"count": DailyViewCount.count + 1},
            )
        )
        own.commit()


def count_view(session: Session, route: Route) -> None:
    try:
        _upsert_view(session, route)
    except Exception:
        log.exception("view count failed for %s", route)


def touch_last_seen(session: Session, account: Account) -> None:
    """Set last_seen_at at most once per UTC day."""
    try:
        now = datetime.now(timezone.utc)
        seen = account.last_seen_at
        if seen is not None and seen.astimezone(timezone.utc).date() >= now.date():
            return
        with Session(bind=session.get_bind()) as own:
            own.execute(
                update(Account).where(Account.id == account.id).values(last_seen_at=now)
            )
            own.commit()
        # mirror without dirtying the request session
        set_committed_value(account, "last_seen_at", now)
    except Exception:
        log.exception("last_seen touch failed")


class PilotStats(BaseModel):
    imported: int
    invited: int
    claimed: int
    pending_claims: int
    public_opt_ins: int
    signups_alumni: int
    signups_students: int
    signups_no_profile: int
    weekly_active: int
    views_7d: dict[str, int]
    students_with_target: int
    students_sharing: int
    discussions_30d: int


def _count(session: Session, stmt) -> int:
    return session.execute(stmt).scalar_one()


def pilot_stats(session: Session) -> PilotStats:
    now = datetime.now(timezone.utc)
    year = now.year
    today = now.date()
    person_count = select(func.count()).select_from(Person)
    acct_person = (
        select(func.count()).select_from(Account).join(Person, Person.id == Account.person_id)
    )
    views = dict(
        session.execute(
            select(DailyViewCount.route, func.coalesce(func.sum(DailyViewCount.count), 0))
            .where(DailyViewCount.day > today - timedelta(days=7))
            .group_by(DailyViewCount.route)
        ).all()
    )
    return PilotStats(
        imported=_count(session, person_count.where(Person.origin == PersonOrigin.import_)),
        invited=_count(
            session,
            select(func.count(func.distinct(InviteOutbox.person_id))).where(
                InviteOutbox.status == OutboxStatus.sent
            ),
        ),
        claimed=_count(session, person_count.where(Person.claimed.is_(True))),
        pending_claims=_count(
            session,
            select(func.count()).select_from(ClaimRequest).where(
                ClaimRequest.status == ClaimStatus.pending
            ),
        ),
        public_opt_ins=_count(
            session,
            person_count.where(
                Person.claimed.is_(True), Person.visibility == Visibility.public_campus
            ),
        ),
        signups_alumni=_count(session, acct_person.where(Person.batch_year <= year)),
        signups_students=_count(session, acct_person.where(Person.batch_year > year)),
        signups_no_profile=_count(
            session,
            select(func.count()).select_from(Account).where(Account.person_id.is_(None)),
        ),
        weekly_active=_count(
            session,
            select(func.count()).select_from(Account).where(
                Account.last_seen_at >= now - timedelta(days=7)
            ),
        ),
        students_with_target=_count(
            session,
            select(func.count()).select_from(StudentTarget)
            .join(Person, Person.id == StudentTarget.person_id)
            .where(Person.batch_year >= year),
        ),
        students_sharing=_count(
            session,
            select(func.count(func.distinct(Consent.person_id)))
            .join(Person, Person.id == Consent.person_id)
            .where(
                Consent.purpose == ConsentPurpose.proctor_sharing,
                Consent.withdrawn_at.is_(None),
                Person.batch_year >= year,
            ),
        ),
        discussions_30d=_count(
            session,
            select(func.count()).select_from(ProctorMentee).where(
                ProctorMentee.last_discussed_at >= now - timedelta(days=30)
            ),
        ),
        views_7d={"pathway": int(views.get("pathway", 0)), "twins": int(views.get("twins", 0))},
    )
