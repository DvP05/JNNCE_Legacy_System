"""Role pathway: the k-anonymised pattern of what seniors in a role did.

Cohort = distinct people in the branch with >= 1 ``job`` event whose entity is
the role. All counts are distinct people (never events). Below ``K_MIN`` nothing
aggregate is returned (not even the cohort size); rows shared by fewer than
``K_MIN`` people are withheld and counted in ``hidden_rows``. ``aggregate_only`` people count but are never named.
"""

from sqlalchemy import Select, distinct, func, select
from sqlalchemy.orm import Session, aliased

from app.config import settings
from app.explainers.service import published_for_role
from app.models import (
    Branch,
    Channel,
    Entity,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    Person,
    Verification,
    Visibility,
)
from app.pathway.schemas import PathwayResult, PatternRow, RoleSummary, SeniorCard
from app.privacy import counted_person, min_cell

MAX_SENIORS = 20
LIST_NAMES = (
    "courses",
    "internships",
    "skills",
    "project_domains",
    "entry_channels",
    "company_segments",
    "ppo_companies",
)

CHANNEL_NAMES = {
    Channel.on_campus: "On campus",
    Channel.off_campus: "Off campus",
    Channel.ppo: "PPO from internship",
    Channel.referral: "Referral",
}
SEGMENT_NAMES = {
    "service": "Service",
    "product": "Product",
    "gcc": "GCC",
    "startup": "Startup",
    "core": "Core",
    "govt_psu": "Govt / PSU",
    "academia": "Academia",
}


def _branch(session: Session, branch_code: str) -> Branch:
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {branch_code!r}")
    return branch


def _cohort_stmt(branch_id: int, role_id: int, verified_only: bool) -> Select:
    stmt = (
        select(Event.person_id)
        .join(Person, Person.id == Event.person_id)
        .where(
            Person.branch_id == branch_id,
            counted_person(),
            Event.kind == EventKind.job,
            Event.entity_id == role_id,
        )
    )
    if verified_only:
        stmt = stmt.where(Event.verification != Verification.self_reported)
    return stmt.distinct()


def _finish(
    rows: list[PatternRow], top_n: int
) -> tuple[list[PatternRow], int]:
    """Sort, withhold rows below K_MIN (before truncation), then keep top_n."""
    rows.sort(key=lambda r: (-r.people, r.name))
    visible, hidden = min_cell(rows, settings.k_min)
    return visible[:top_n], hidden


def _rows(
    session: Session, stmt: Select, cohort_size: int, top_n: int
) -> tuple[list[PatternRow], int]:
    """stmt yields (key, name, people); share, min-cell, order, truncate."""
    rows = [
        PatternRow(key=str(k), name=n, people=p, share=round(p / cohort_size, 2))
        for k, n, p in session.execute(stmt).all()
        if p >= 1
    ]
    return _finish(rows, top_n)


def _entity_rows(
    session: Session, cohort_ids, cohort_size: int, top_n: int, kind: EventKind, col
) -> tuple[list[PatternRow], int]:
    """Distinct cohort people per entity referenced by ``col`` on events of ``kind``."""
    stmt = (
        select(
            Entity.key,
            Entity.name,
            func.count(distinct(Event.person_id)).label("people"),
        )
        .join(Entity, Entity.id == col)
        .where(Event.kind == kind, Event.person_id.in_(cohort_ids))
        .group_by(Entity.id, Entity.key, Entity.name)
    )
    return _rows(session, stmt, cohort_size, top_n)


def _role_hidden(session: Session, branch_id: int, role_id: int) -> bool:
    """True when the role's cohort is below K_MIN and nobody in it is public_campus."""
    people, public = session.execute(
        select(
            func.count(distinct(Event.person_id)),
            func.count(distinct(Event.person_id)).filter(
                Person.visibility == Visibility.public_campus
            ),
        )
        .join(Person, Person.id == Event.person_id)
        .where(
            Person.branch_id == branch_id,
            counted_person(),
            Event.kind == EventKind.job,
            Event.entity_id == role_id,
        )
    ).one()
    return people < settings.k_min and public == 0


def role_pathway(
    session: Session,
    branch_code: str,
    role_key: str,
    verified_only: bool = False,
    top_n: int = 10,
) -> PathwayResult:
    """Pathway for ``role_key`` in ``branch_code``.

    With ``verified_only`` the cohort is defined only by job events whose
    verification is not ``self_reported``; pattern rows are then computed over
    that (smaller) cohort's events of every verification level.
    """
    branch = _branch(session, branch_code)
    role = session.scalar(
        select(Entity).where(Entity.kind == EntityKind.role, Entity.key == role_key)
    )
    if role is None:
        raise LookupError(f"unknown role {role_key!r}")

    if _role_hidden(session, branch.id, role.id):
        raise LookupError(f"unknown role {role_key!r}")

    cohort_ids = _cohort_stmt(branch.id, role.id, verified_only).scalar_subquery()
    cohort_size = (
        session.scalar(select(func.count()).select_from(_cohort_stmt(branch.id, role.id, verified_only).subquery()))
        or 0
    )

    result = dict(
        branch_code=branch.code,
        role_key=role.key,
        role_name=role.name,
        cohort_size=cohort_size,
        verified_only=verified_only,
    )
    hidden: dict[str, int] = {}
    if cohort_size < settings.k_min:
        return PathwayResult(
            **{**result, "cohort_size": None},
            hidden_rows=dict.fromkeys(LIST_NAMES, 0),
            suppressed=True,
            courses=[],
            internships=[],
            skills=[],
            project_domains=[],
            entry_channels=[],
            company_segments=[],
            ppo_companies=[],
            seniors=[],
            explainers=published_for_role(session, role.id, branch.id, suppressed=True),
        )

    n = cohort_size
    courses, hidden["courses"] = _entity_rows(
        session, cohort_ids, n, top_n, EventKind.course, Event.entity_id
    )
    internships, hidden["internships"] = _entity_rows(
        session, cohort_ids, n, top_n, EventKind.internship, Event.org_entity_id
    )
    project_domains, hidden["project_domains"] = _entity_rows(
        session, cohort_ids, n, top_n, EventKind.project, Event.entity_id
    )

    skills, hidden["skills"] = _rows(
        session,
        select(
            Entity.key, Entity.name, func.count(distinct(Event.person_id)).label("people")
        )
        .select_from(EventSkill)
        .join(Event, Event.id == EventSkill.event_id)
        .join(Entity, Entity.id == EventSkill.entity_id)
        .where(Event.person_id.in_(cohort_ids))
        .group_by(Entity.id, Entity.key, Entity.name),
        n,
        top_n,
    )

    role_jobs = (Event.kind == EventKind.job, Event.entity_id == role.id, Event.person_id.in_(cohort_ids))

    channel_rows = session.execute(
        select(Event.channel, func.count(distinct(Event.person_id)).label("people"))
        .where(*role_jobs, Event.channel.is_not(None))
        .group_by(Event.channel)
    ).all()
    entry_channels, hidden["entry_channels"] = _finish(
        [
            PatternRow(
                key=c.value, name=CHANNEL_NAMES[c], people=p, share=round(p / n, 2)
            )
            for c, p in channel_rows
        ],
        top_n,
    )

    org = aliased(Entity)
    segment_rows = session.execute(
        select(org.segment, func.count(distinct(Event.person_id)).label("people"))
        .join(org, org.id == Event.org_entity_id)
        .where(*role_jobs, org.segment.is_not(None))
        .group_by(org.segment)
    ).all()
    company_segments, hidden["company_segments"] = _finish(
        [
            PatternRow(
                key=s.value, name=SEGMENT_NAMES[s.value], people=p, share=round(p / n, 2)
            )
            for s, p in segment_rows
        ],
        top_n,
    )

    ppo_companies, hidden["ppo_companies"] = _rows(
        session,
        select(org.key, org.name, func.count(distinct(Event.person_id)).label("people"))
        .join(org, org.id == Event.org_entity_id)
        .where(*role_jobs, Event.channel == Channel.ppo)
        .group_by(org.id, org.key, org.name),
        n,
        top_n,
    )

    # Seniors: public cohort members, latest job event for this role (R5) per person.
    job_rows = session.execute(
        select(Person, Event, org.name)
        .join(Event, Event.person_id == Person.id)
        .outerjoin(org, org.id == Event.org_entity_id)
        .where(
            Person.id.in_(cohort_ids),
            counted_person(),
            Person.visibility == Visibility.public_campus,
            Event.kind == EventKind.job,
            Event.entity_id == role.id,
        )
        .order_by(
            func.coalesce(Event.start_date, Event.end_date).desc().nulls_last(),
            Event.id.desc(),
        )
    ).all()
    latest: dict[int, SeniorCard] = {}
    for person, event, company in job_rows:
        if person.id not in latest:
            latest[person.id] = SeniorCard(
                person_id=person.id,
                display_name=person.display_name,
                batch_year=person.batch_year,
                current_title=event.title or role.name,
                company=company,
            )
    seniors = sorted(
        latest.values(), key=lambda s: (-s.batch_year, s.display_name, s.person_id)
    )[:MAX_SENIORS]

    return PathwayResult(
        **result,
        hidden_rows=hidden,
        suppressed=False,
        courses=courses,
        internships=internships,
        skills=skills,
        project_domains=project_domains,
        entry_channels=entry_channels,
        company_segments=company_segments,
        ppo_companies=ppo_companies,
        seniors=seniors,
        explainers=published_for_role(session, role.id, branch.id),
    )


def list_roles(session: Session, branch_code: str) -> list[RoleSummary]:
    """Roles with >= K_MIN people or a public_campus holder; people hidden below K_MIN."""
    branch = _branch(session, branch_code)
    rows = session.execute(
        select(
            Entity.key,
            Entity.name,
            func.count(distinct(Event.person_id)).label("people"),
            func.count(distinct(Event.person_id))
            .filter(Person.visibility == Visibility.public_campus)
            .label("public_people"),
        )
        .join(Entity, Entity.id == Event.entity_id)
        .join(Person, Person.id == Event.person_id)
        .where(
            Person.branch_id == branch.id,
            counted_person(),
            Event.kind == EventKind.job,
            Entity.kind == EntityKind.role,
        )
        .group_by(Entity.id, Entity.key, Entity.name)
    ).all()
    summaries = [
        RoleSummary(key=k, name=n, people=p if p >= settings.k_min else None)
        for k, n, p, pub in rows
        if p >= settings.k_min or pub > 0
    ]
    summaries.sort(key=lambda r: (r.people is None, -(r.people or 0), r.name))
    return summaries
