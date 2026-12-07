"""Small-cell suppression helpers and the counted-person rule."""

from sqlalchemy import ColumnElement, exists, or_, select
from sqlalchemy.orm import aliased

from app.models import Person, PersonOrigin, Vouch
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
