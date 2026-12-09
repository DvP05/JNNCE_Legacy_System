"""Senior-written role explainers: write, moderate, and (published only) show."""

from datetime import UTC, datetime

from sqlalchemy import exists, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.explainers.schemas import ExplainerOut
from app.models import (
    Account,
    Entity,
    EntityKind,
    Event,
    EventKind,
    ExplainerStatus,
    Person,
    RoleExplainer,
    Visibility,
)
from app.privacy import counted_person
from app.profile.service import CLAIM_WAITING, claim_pending

BODY_MIN, BODY_MAX = 80, 1500
MAX_PUBLIC = 3
DUPLICATE = "you already have an explainer for this role"


class ExplainerError(Exception):
    def __init__(self, status: int, detail: str) -> None:
        self.status = status
        self.detail = detail


def _person(session: Session, account: Account) -> Person | None:
    return session.get(Person, account.person_id) if account.person_id is not None else None


def _is_counted(session: Session, person_id: int) -> bool:
    return (
        session.scalar(select(Person.id).where(Person.id == person_id, counted_person()))
        is not None
    )


def writable_roles(session: Session, account: Account) -> list[tuple[str, str]]:
    """(key, name) of roles the member holds a job for; empty unless counted."""
    if account.person_id is None or not _is_counted(session, account.person_id):
        return []
    rows = session.execute(
        select(Entity.key, Entity.name)
        .join(Event, Event.entity_id == Entity.id)
        .where(
            Event.person_id == account.person_id,
            Event.kind == EventKind.job,
            Entity.kind == EntityKind.role,
        )
        .distinct()
        .order_by(Entity.name, Entity.key)
    ).all()
    return [(k, n) for k, n in rows]


def create(session: Session, account: Account, role_key: str, body: str) -> RoleExplainer:
    person = _person(session, account)
    if person is None:
        raise ExplainerError(409, "create your profile first")
    if claim_pending(session, person.id):  # R6: no writing until staff approve
        raise ExplainerError(409, CLAIM_WAITING)
    if not _is_counted(session, person.id):
        raise ExplainerError(422, "your profile must count before you can write an explainer")
    held = dict(writable_roles(session, account))
    if role_key not in held:
        raise ExplainerError(422, "you can only write about a role you've held")
    text = body.strip()
    if not BODY_MIN <= len(text) <= BODY_MAX:
        raise ExplainerError(422, f"must be between {BODY_MIN} and {BODY_MAX} characters")
    role = session.scalar(
        select(Entity).where(Entity.kind == EntityKind.role, Entity.key == role_key)
    )
    live = session.scalar(
        select(RoleExplainer.id).where(
            RoleExplainer.author_person_id == person.id,
            RoleExplainer.role_entity_id == role.id,
            RoleExplainer.status != ExplainerStatus.rejected,
        )
    )
    if live is not None:
        raise ExplainerError(409, DUPLICATE)
    row = RoleExplainer(
        author_person_id=person.id,
        role_entity_id=role.id,
        body=text,
        status=ExplainerStatus.pending,
    )
    try:
        with session.begin_nested():
            session.add(row)
    except IntegrityError:  # lost a race against the partial unique index
        raise ExplainerError(409, DUPLICATE)
    session.refresh(row)
    return row


def mine(session: Session, account: Account) -> list[tuple[RoleExplainer, Entity]]:
    if account.person_id is None:
        return []
    return [
        (ex, role)
        for ex, role in session.execute(
            select(RoleExplainer, Entity)
            .join(Entity, Entity.id == RoleExplainer.role_entity_id)
            .where(RoleExplainer.author_person_id == account.person_id)
            .order_by(RoleExplainer.created_at.desc(), RoleExplainer.id.desc())
        ).all()
    ]


def delete_own(session: Session, account: Account, explainer_id: int) -> None:
    row = session.get(RoleExplainer, explainer_id)
    if row is None or account.person_id is None or row.author_person_id != account.person_id:
        raise ExplainerError(404, "explainer not found")
    if claim_pending(session, account.person_id):  # R6
        raise ExplainerError(409, CLAIM_WAITING)
    session.delete(row)


def staff_list(session: Session, status: ExplainerStatus | None) -> list[dict]:
    stmt = (
        select(RoleExplainer, Entity, Person, Account.email)
        .join(Entity, Entity.id == RoleExplainer.role_entity_id)
        .join(Person, Person.id == RoleExplainer.author_person_id)
        .outerjoin(Account, Account.person_id == Person.id)
        .order_by(RoleExplainer.created_at, RoleExplainer.id)
    )
    if status is not None:
        stmt = stmt.where(RoleExplainer.status == status)
    return [
        {
            "id": ex.id,
            "role_key": role.key,
            "role_name": role.name,
            "body": ex.body,
            "status": ex.status,
            "created_at": ex.created_at,
            "decided_at": ex.decided_at,
            "author_person_id": person.id,
            "author_display_name": person.display_name,
            "author_batch_year": person.batch_year,
            "email": email,
        }
        for ex, role, person, email in session.execute(stmt).all()
    ]


def decide(
    session: Session, staff: Account, explainer_id: int, status: ExplainerStatus
) -> RoleExplainer:
    row = session.scalar(
        select(RoleExplainer).where(RoleExplainer.id == explainer_id).with_for_update()
    )
    if row is None:
        raise ExplainerError(404, "explainer not found")
    if row.status != ExplainerStatus.pending:
        raise ExplainerError(409, "already decided")
    row.status = status
    row.decided_at = datetime.now(UTC)
    row.decided_by_account_id = staff.id
    session.flush()
    return row


def published_for_role(
    session: Session, role_id: int, branch_id: int, suppressed: bool = False
) -> list[ExplainerOut]:
    """Newest published explainers (max 3) whose author still counts.

    When the pathway is suppressed (fewer than K_MIN counted people) a "A {year}
    graduate" label could single someone out, so only public authors are shown.
    """
    public_only = (
        (Person.visibility == Visibility.public_campus,) if suppressed else ()
    )
    rows = session.execute(
        select(RoleExplainer, Person, Entity.key)
        .join(Person, Person.id == RoleExplainer.author_person_id)
        .join(Entity, Entity.id == RoleExplainer.role_entity_id)
        .where(
            RoleExplainer.role_entity_id == role_id,
            RoleExplainer.status == ExplainerStatus.published,
            Person.branch_id == branch_id,
            counted_person(),
            *public_only,
            exists().where(
                Event.person_id == Person.id,
                Event.kind == EventKind.job,
                Event.entity_id == RoleExplainer.role_entity_id,
            ),
        )
        .order_by(RoleExplainer.decided_at.desc(), RoleExplainer.id.desc())
        .limit(MAX_PUBLIC)
    ).all()
    return [
        ExplainerOut(
            id=ex.id,
            role_key=key,
            author_label=(
                p.display_name
                if p.visibility == Visibility.public_campus
                else f"A {p.batch_year} graduate"
            ),
            body=ex.body,
            published_at=ex.decided_at,
        )
        for ex, p, key in rows
    ]
