"""Small-cell suppression helpers and the counted-person rule."""

from sqlalchemy import ColumnElement, Select, exists, func, or_, select, union, union_all
from sqlalchemy.orm import aliased

from app.config import settings
from app.models import Event, EventKind, EventSkill, Person, PersonOrigin, Visibility, Vouch
from app.pathway.schemas import PatternRow


def min_cell(rows: list[PatternRow], k_min: int) -> tuple[list[PatternRow], int]:
    """Keep rows shared by at least ``k_min`` people; return (kept, number withheld)."""
    kept = [r for r in rows if r.people >= k_min]
    return kept, len(rows) - len(kept)


def base_trusted(person=Person) -> ColumnElement[bool]:
    """Pre-loaded (seed/import) or staff-verified; not dependent on anyone's vouch."""
    return or_(person.origin != PersonOrigin.self_service, person.verified_at.is_not(None))


def counted_person() -> ColumnElement[bool]:
    """Only these people may enter any statistic, ranking, roles list or evaluation.

    Base-trusted, or actively vouched for (one level deep) by a base-trusted person.
    Correlated to the ``Person`` entity of the enclosing query.
    """
    voucher = aliased(Person)
    return or_(
        base_trusted(),
        exists(
            select(Vouch.id)
            .join(voucher, voucher.id == Vouch.voucher_person_id)
            .where(
                Vouch.vouchee_person_id == Person.id,
                Vouch.withdrawn_at.is_(None),
                base_trusted(voucher),
            )
        ),
    )


def entity_refs():
    """Subquery (person_id, entity_id): every reference from a person's events to an entity,
    via entity_id, org_entity_id or an event skill (unfiltered; duplicates possible)."""
    return union_all(
        select(Event.person_id.label("person_id"), Event.entity_id.label("entity_id")),
        select(Event.person_id, Event.org_entity_id),
        select(Event.person_id, EventSkill.entity_id).join(
            EventSkill, EventSkill.event_id == Event.id
        ),
    ).subquery("refs")


def entity_people(branch_id: int):
    """Subquery (entity_id, people): distinct counted branch people referencing each entity
    via entity_id, org_entity_id or an event skill."""
    refs = entity_refs()
    return (
        select(refs.c.entity_id, func.count(func.distinct(refs.c.person_id)).label("people"))
        .join(Person, Person.id == refs.c.person_id)
        .where(Person.branch_id == branch_id, counted_person(), refs.c.entity_id.is_not(None))
        .group_by(refs.c.entity_id)
        .subquery("entity_people")
    )


def safe_entities(branch_id: int) -> Select:
    """Entity ids a non-staff reader may see (the safe vocabulary).

    Referenced by at least ``k_min`` counted branch people, or a role with at least one
    counted public_campus holder with a job event.
    """
    ep = entity_people(branch_id)
    k_safe = select(ep.c.entity_id).where(ep.c.people >= settings.k_min)
    public_role = (
        select(Event.entity_id)
        .join(Person, Person.id == Event.person_id)
        .where(
            Event.kind == EventKind.job,
            Event.entity_id.is_not(None),
            Person.branch_id == branch_id,
            Person.visibility == Visibility.public_campus,
            counted_person(),
        )
    )
    return union(k_safe, public_role)
