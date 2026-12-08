from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.entities import normalize_key
from app.models import Branch, Entity, EntityKind
from app.privacy import entity_people, safe_entities
from app.search.schemas import SearchHit
from app.search.trigram import similarity

SEARCH_KINDS = (
    EntityKind.role,
    EntityKind.course,
    EntityKind.skill,
    EntityKind.company,
    EntityKind.project_domain,
)
MIN_SIMILARITY = 0.25


def _branch_id(session: Session, code: str) -> int:
    bid = session.scalar(select(Branch.id).where(Branch.code == code))
    if bid is None:
        raise LookupError(code)
    return bid


def _masked(people: int | None) -> int:
    """Sort key that never exposes the order of counts below k_min."""
    return people if people is not None and people >= settings.k_min else 0


def _hit(e: Entity, people: int | None) -> SearchHit:
    return SearchHit(
        kind=e.kind, key=e.key, name=e.name,
        people=people if people is not None and people >= settings.k_min else None,
        href=f"/roles/{e.key}" if e.kind == EntityKind.role else None,
    )


def _safe_rows(session: Session, branch_id: int, kinds):
    ep = entity_people(branch_id)
    stmt = (
        select(Entity, ep.c.people)
        .outerjoin(ep, ep.c.entity_id == Entity.id)
        .where(Entity.id.in_(safe_entities(branch_id)), Entity.kind.in_(list(kinds)))
    )
    return session.execute(stmt).all()


def search(
    session: Session, branch_code: str, q: str, kinds: list[EntityKind], limit: int
) -> list[SearchHit]:
    bid = _branch_id(session, branch_code)
    try:
        qkey = normalize_key(q)
    except ValueError:
        qkey = None
    ranked = []
    for e, people in _safe_rows(session, bid, kinds):
        prefix = qkey is not None and e.key.startswith(qkey)
        sim = similarity(e.name, q)
        if not prefix and sim < MIN_SIMILARITY:
            continue
        ranked.append((not prefix, -sim, -_masked(people), e.name, e, people))
    ranked.sort(key=lambda t: t[:4])
    return [_hit(e, p) for *_, e, p in ranked[:limit]]


def top_entities(session: Session, branch_code: str, kind: EntityKind, limit: int) -> list[SearchHit]:
    bid = _branch_id(session, branch_code)
    rows = _safe_rows(session, bid, [kind])
    rows.sort(key=lambda r: (-_masked(r[1]), r[0].name))
    return [_hit(e, p) for e, p in rows[:limit]]
