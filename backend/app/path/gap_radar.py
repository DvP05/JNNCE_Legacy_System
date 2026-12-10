"""Gap Radar: what seniors who reached the target role had that the student doesn't yet.

Rows come only from ``role_pathway`` (never from seniors' events), so the radar can
never show a row or percentage the public role page withholds.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE
from app.models import (
    Entity,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    Person,
    RoadmapStep,
    StudentTarget,
)
from app.path.schemas import GapItem, GapRadarResult
from app.path.students import PathError
from app.pathway.schemas import RoleSummary
from app.pathway.service import list_roles, role_pathway

BRANCH = PILOT_BRANCH_CODE
NOTICE = "Fewer than 5 seniors have reached this role yet — pick a broader role or check back later."
LIST_KINDS = {
    "courses": EntityKind.course,
    "internships": EntityKind.company,
    "skills": EntityKind.skill,
    "project_domains": EntityKind.project_domain,
}


def _pathway_or_none(session: Session, role_key: str):
    try:
        result = role_pathway(session, BRANCH, role_key)
    except LookupError:
        return None
    return None if result.suppressed else result


def usable_target_roles(session: Session, branch_code: str = BRANCH) -> list[RoleSummary]:
    """Roles whose pathway is neither hidden nor suppressed."""
    usable = []
    for role in list_roles(session, branch_code):
        try:
            result = role_pathway(session, branch_code, role.key)
        except LookupError:
            continue
        if not result.suppressed:
            usable.append(role)
    return usable


def set_target(session: Session, person: Person, role_key: str) -> None:
    if role_key not in {r.key for r in usable_target_roles(session)}:
        raise PathError(422, "Pick a role from the list.")
    role = session.scalar(
        select(Entity).where(Entity.kind == EntityKind.role, Entity.key == role_key)
    )
    target = session.get(StudentTarget, person.id)
    if target is None:
        session.add(StudentTarget(person_id=person.id, role_entity_id=role.id))
    else:
        target.role_entity_id = role.id
        target.updated_at = func.now()
    session.flush()


def gap_radar(session: Session, person: Person) -> GapRadarResult:
    target = session.get(StudentTarget, person.id)
    role = session.get(Entity, target.role_entity_id) if target else None
    if role is None:
        return GapRadarResult(
            target_role_key=None, target_role_name=None, available=False, notice=None,
            cohort_size=None, items=[], gaps=[], top_gaps=[],
        )
    unavailable = GapRadarResult(
        target_role_key=role.key, target_role_name=role.name, available=False,
        notice=NOTICE, cohort_size=None, items=[], gaps=[], top_gaps=[],
    )
    page = _pathway_or_none(session, role.key)
    if page is None:
        return unavailable

    # Same event kind and column that role_pathway counts each list from.
    own_pairs = [
        (EventKind.course, Event.entity_id, EntityKind.course),
        (EventKind.internship, Event.org_entity_id, EntityKind.company),
        (EventKind.project, Event.entity_id, EntityKind.project_domain),
    ]
    own: set[tuple[EntityKind, str]] = set()
    for event_kind, col, entity_kind in own_pairs:
        own |= {
            (entity_kind, key)
            for key in session.scalars(
                select(Entity.key)
                .join(Event, col == Entity.id)
                .where(Event.person_id == person.id, Event.kind == event_kind)
                .distinct()
            )
        }
    own |= {
        (EntityKind.skill, key)
        for key in session.scalars(
            select(Entity.key)
            .select_from(EventSkill)
            .join(Event, Event.id == EventSkill.event_id)
            .join(Entity, Entity.id == EventSkill.entity_id)
            .where(Event.person_id == person.id)
            .distinct()
        )
    }
    in_roadmap = {
        (kind, key)
        for kind, key in session.execute(
            select(Entity.kind, Entity.key)
            .join(RoadmapStep, RoadmapStep.entity_id == Entity.id)
            .where(RoadmapStep.person_id == person.id)
            .distinct()
        )
    }

    rows = [(name, kind, row) for name, kind in LIST_KINDS.items() for row in getattr(page, name)]
    ids = {
        (kind, key): eid
        for eid, kind, key in session.execute(
            select(Entity.id, Entity.kind, Entity.key).where(
                Entity.key.in_({row.key for _, _, row in rows}),
                Entity.kind.in_(set(LIST_KINDS.values())),
            )
        )
    }
    items: list[GapItem] = []
    for list_name, kind, row in rows:
        items.append(
            GapItem(
                list=list_name, key=row.key, entity_id=ids[(kind, row.key)],
                name=row.name, people=row.people, share=row.share,
                has=(kind, row.key) in own, in_roadmap=(kind, row.key) in in_roadmap,
            )
        )
    gaps = sorted((i for i in items if not i.has), key=lambda i: (-i.share, i.name))
    return GapRadarResult(
        target_role_key=role.key, target_role_name=role.name, available=True, notice=None,
        cohort_size=page.cohort_size, items=items, gaps=gaps,
        top_gaps=[g for g in gaps if not g.in_roadmap][:3],
    )
