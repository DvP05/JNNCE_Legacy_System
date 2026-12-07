"""Constellation: roles, courses, skills, companies and project areas shared by at
least K_MIN counted seniors, linked when at least K_MIN counted seniors share a pair.

Nodes are entities of the five kinds with >= K_MIN distinct counted branch people
(the public-holder role exception does not apply here). The node cap (120, people
desc then name) is applied first; edges are then taken among kept nodes only, with
>= K_MIN shared people, capped at 360 (people desc, then source/target id).
``hidden_edges`` counts distinct pairs among kept nodes shared by 1..K_MIN-1
people; pairs touching dropped nodes are never counted. The graph is "suppressed"
when the branch has fewer than K_MIN counted people with an event; that number is
never exposed.

Results are cached in-process for 60 s per branch (``_CACHE``), so an entry may show
data up to 60 s old. Pass ``refresh=True`` to bypass the cache (used by tests).
"""

import time
from collections import Counter
from itertools import combinations

from sqlalchemy import func, select, union_all
from sqlalchemy.orm import Session

from app.config import settings
from app.explore.schemas import ConstellationEdge, ConstellationNode, ConstellationResult
from app.models import Branch, Entity, EntityKind, Event, EventSkill, Person
from app.privacy import counted_person

MAX_NODES = 120
MAX_EDGES = 360
TTL_SECONDS = 60.0
KINDS = (
    EntityKind.role, EntityKind.course, EntityKind.skill,
    EntityKind.company, EntityKind.project_domain,
)

_CACHE: dict[str, tuple[float, ConstellationResult]] = {}


def build_constellation(
    person_sets: dict[int, set[int]],
    meta: dict[int, tuple[str, str, str]],
    k_min: int,
) -> tuple[list[ConstellationNode], list[ConstellationEdge], int]:
    """person_sets: entity ids per person; meta: entity id -> (kind, key, name)."""
    holders = Counter(e for s in person_sets.values() for e in s if e in meta)
    eligible = [e for e, n in holders.items() if n >= k_min]
    eligible.sort(key=lambda e: (-holders[e], meta[e][2], meta[e][0], meta[e][1]))
    kept = set(eligible[:MAX_NODES])
    node_id = {e: f"{meta[e][0]}:{meta[e][1]}" for e in kept}

    pair_counts: Counter = Counter()
    for s in person_sets.values():
        mine = sorted(e for e in s if e in kept)
        for a, b in combinations(mine, 2):
            pair_counts[(a, b)] += 1

    edges: list[ConstellationEdge] = []
    hidden = 0
    for (a, b), n in pair_counts.items():
        if n < k_min:
            hidden += 1
            continue
        s, t = sorted((node_id[a], node_id[b]))
        edges.append(ConstellationEdge(source=s, target=t, people=n))
    edges.sort(key=lambda e: (-e.people, e.source, e.target))
    edges = edges[:MAX_EDGES]

    nodes = [
        ConstellationNode(
            id=node_id[e], kind=meta[e][0], key=meta[e][1], name=meta[e][2],
            people=holders[e],
            href=f"/roles/{meta[e][1]}" if meta[e][0] == EntityKind.role else None,
        )
        for e in eligible[:MAX_NODES]
    ]
    return nodes, edges, hidden


def _compute(session: Session, branch: Branch) -> ConstellationResult:
    k = settings.k_min
    population = session.scalar(
        select(func.count(func.distinct(Event.person_id)))
        .join(Person, Person.id == Event.person_id)
        .where(Person.branch_id == branch.id, counted_person())
    )
    if (population or 0) < k:
        return ConstellationResult(
            branch_code=branch.code, nodes=[], edges=[], hidden_edges=0, suppressed=True
        )

    refs = union_all(
        select(Event.person_id.label("person_id"), Event.entity_id.label("entity_id")),
        select(Event.person_id, Event.org_entity_id),
        select(Event.person_id, EventSkill.entity_id).join(
            EventSkill, EventSkill.event_id == Event.id
        ),
    ).subquery("refs")
    pairs = session.execute(
        select(refs.c.person_id, refs.c.entity_id)
        .join(Person, Person.id == refs.c.person_id)
        .join(Entity, Entity.id == refs.c.entity_id)
        .where(Person.branch_id == branch.id, counted_person(), Entity.kind.in_(KINDS))
        .distinct()
    ).all()
    person_sets: dict[int, set[int]] = {}
    for pid, eid in pairs:
        person_sets.setdefault(pid, set()).add(eid)
    ids = {e for _, e in pairs}
    meta = {
        e.id: (e.kind.value, e.key, e.name)
        for e in session.scalars(select(Entity).where(Entity.id.in_(ids)))
    } if ids else {}

    nodes, edges, hidden = build_constellation(person_sets, meta, k)
    return ConstellationResult(
        branch_code=branch.code, nodes=nodes, edges=edges, hidden_edges=hidden,
        suppressed=False,
    )


def constellation_for_branch(
    session: Session, branch_code: str, refresh: bool = False
) -> ConstellationResult:
    now = time.monotonic()
    if not refresh:
        hit = _CACHE.get(branch_code)
        if hit is not None and hit[0] > now:
            return hit[1]
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {branch_code!r}")
    result = _compute(session, branch)
    _CACHE[branch_code] = (now + TTL_SECONDS, result)
    return result
