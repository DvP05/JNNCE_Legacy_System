"""Path Twins: IDF-weighted Jaccard over semester snapshots of graduated seniors.

Queries never create entities. ``aggregate_only`` people are never named.
"""

import math
from collections import defaultdict
from dataclasses import dataclass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.entities import normalize_key
from app.models import (
    OUTCOME_KINDS,
    Branch,
    Entity,
    EntityAlias,
    Event,
    EventKind,
    EventSkill,
    Person,
    Visibility,
)
from app.privacy import counted_person
from app.twins.schemas import Twin, TwinQuery, TwinsResult

MAX_NEXT_STEPS = 5
DIST_NEIGHBOURHOOD = 20


@dataclass(frozen=True)
class RankedCandidate:
    person_id: int
    similarity: float
    shared_ids: frozenset[int]
    public: bool


def _outcome_events(session: Session, person_id: int) -> list[Event]:
    """All outcome events of a person, latest first (R5)."""
    when = func.coalesce(Event.start_date, Event.end_date)
    return list(
        session.scalars(
            select(Event)
            .where(Event.person_id == person_id, Event.kind.in_(OUTCOME_KINDS))
            .order_by(when.desc().nulls_last(), Event.id.desc())
        )
    )


def _label(session: Session, ev: Event) -> str | None:
    if ev.kind == EventKind.other_outcome:
        return ev.title
    name = session.scalar(select(Entity.name).where(Entity.id == ev.entity_id))
    if name is None:
        return None
    return f"Higher studies: {name}" if ev.kind == EventKind.higher_study else name


def latest_outcome_label(session: Session, person_id: int) -> str | None:
    events = _outcome_events(session, person_id)
    return _label(session, events[0]) if events else None


def resolve_items(session: Session, items: list[str]):
    """Return (S entity ids, matched raw items, unknown raw items); never creates."""
    s_ids: set[int] = set()
    matched: list[str] = []
    unknown: list[str] = []
    seen: set[str] = set()
    seen_unknown: set[str] = set()
    for raw in items:
        try:
            key = normalize_key(raw)
        except ValueError:
            key = None
        if key is not None and key in seen:
            continue
        ids: set[int] = set()
        if key is not None:
            ids |= set(session.scalars(select(Entity.id).where(Entity.key == key)))
            ids |= set(
                session.scalars(select(EntityAlias.entity_id).where(EntityAlias.alias_key == key))
            )
            seen.add(key)
        if ids:
            s_ids |= ids
            matched.append(raw)
        elif raw not in seen_unknown:
            seen_unknown.add(raw)
            unknown.append(raw)
    return s_ids, matched, unknown


def _weights(snaps: dict[int, set[int]], n: int):
    df: dict[int, int] = defaultdict(int)
    for snap in snaps.values():
        for e in snap:
            df[e] += 1

    def weight(e: int) -> float:
        return math.log(1 + n / max(df.get(e, 0), 1))

    return weight


def _rank(
    session: Session,
    branch_id: int,
    s_ids: set[int],
    semester: int,
    exclude_person_id: int | None,
):
    """Return (ranked candidates, weight function)."""
    if not s_ids:
        return [], None
    # Candidates: branch people with at least one outcome event.
    cand_stmt = select(Person.id, Person.visibility).where(
        Person.branch_id == branch_id,
        counted_person(),
        select(Event.id)
        .where(Event.person_id == Person.id, Event.kind.in_(OUTCOME_KINDS))
        .exists(),
    )
    if exclude_person_id is not None:
        cand_stmt = cand_stmt.where(Person.id != exclude_person_id)
    vis = {pid: v == Visibility.public_campus for pid, v in session.execute(cand_stmt)}
    n = len(vis)
    if n == 0:
        return [], None

    # One query for all snapshot pairs (event entity + event skills).
    in_scope = (
        Event.semester.is_not(None),
        Event.semester <= semester,
        Event.kind.not_in(OUTCOME_KINDS),  # leak guard: outcomes never enter a snapshot
        Event.person_id.in_(vis),
    )
    direct = select(Event.person_id, Event.entity_id).where(
        *in_scope, Event.entity_id.is_not(None)
    )
    skills = (
        select(Event.person_id, EventSkill.entity_id)
        .join(EventSkill, EventSkill.event_id == Event.id)
        .where(*in_scope)
    )
    snaps: dict[int, set[int]] = defaultdict(set)
    for pid, eid in session.execute(direct.union(skills)):
        snaps[pid].add(eid)

    weight = _weights(snaps, n)
    ranked: list[RankedCandidate] = []
    for pid, snap in snaps.items():
        inter = s_ids & snap
        if not inter:
            continue
        num = sum(weight(e) for e in inter)
        den = sum(weight(e) for e in s_ids | snap)
        if den <= 0:
            continue
        sim = num / den
        if sim > 0:
            ranked.append(RankedCandidate(pid, sim, frozenset(inter), vis[pid]))
    ranked.sort(key=lambda c: (-c.similarity, c.person_id))
    return ranked, weight


def rank_candidates(
    session: Session,
    branch_id: int,
    s_ids: set[int],
    semester: int,
    exclude_person_id: int | None = None,
) -> list[RankedCandidate]:
    """All candidates with similarity > 0, sorted (similarity desc, person_id asc)."""
    return _rank(session, branch_id, s_ids, semester, exclude_person_id)[0]


def path_twins(
    session: Session, q: TwinQuery, exclude_person_id: int | None = None
) -> TwinsResult:
    branch = session.scalar(select(Branch).where(Branch.code == q.branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {q.branch_code!r}")

    s_ids, matched, unknown = resolve_items(session, q.items)
    ranked, weight = _rank(session, branch.id, s_ids, q.semester, exclude_person_id)

    # Distribution over the wider neighbourhood (all visibilities), so it cannot be
    # differenced against the public-only cards.
    window = ranked[:DIST_NEIGHBOURHOOD]
    card_ranked = [c for c in ranked if c.public][: q.k]
    card_ids = {c.person_id for c in card_ranked}
    # Subtracting cards from the distribution must never expose a small hidden remainder.
    hidden = sum(1 for c in window if c.person_id not in card_ids)
    suppressed = len(window) < settings.k_min or not (
        hidden == 0 or hidden >= settings.k_min
    )
    dist: dict[str, int] | None = None
    neighbourhood: int | None = None
    if not suppressed:
        neighbourhood = len(window)
        counts: dict[str, int] = defaultdict(int)
        for c in window:
            label = latest_outcome_label(session, c.person_id)
            if label is not None:
                counts[label] += 1
        # Min-cell: labels shared by < K_MIN people are folded into "Other paths",
        # which is itself shown only when its total reaches K_MIN.
        kept = {k: v for k, v in counts.items() if v >= settings.k_min}
        other = sum(v for v in counts.values() if v < settings.k_min)
        if other >= settings.k_min:
            kept["Other paths"] = other
        dist = dict(sorted(kept.items(), key=lambda kv: (-kv[1], kv[0])))

    twins: list[Twin] = []
    for c in card_ranked:
        p = session.get(Person, c.person_id)
        names = {
            e.id: e.name
            for e in session.scalars(select(Entity).where(Entity.id.in_(c.shared_ids)))
        }
        # the same name can belong to entities of different kinds: list it once
        shared = list(
            dict.fromkeys(
                names[e] for e in sorted(c.shared_ids, key=lambda e: (-weight(e), names[e]))
            )
        )
        steps = session.execute(
            select(Event.title, Entity.name)
            .outerjoin(Entity, Entity.id == Event.entity_id)
            .where(Event.person_id == c.person_id, Event.semester > q.semester)
            .order_by(Event.semester, Event.id)
            .limit(MAX_NEXT_STEPS * 4)
        ).all()
        next_steps = [t or nm for t, nm in steps if (t or nm)][:MAX_NEXT_STEPS]
        outcomes = [
            lbl for ev in _outcome_events(session, c.person_id) if (lbl := _label(session, ev))
        ]
        twins.append(
            Twin(
                label=p.display_name,
                person_id=p.id,
                batch_year=p.batch_year,
                similarity=round(c.similarity, 3),
                shared=shared,
                next_steps=next_steps,
                outcomes=outcomes,
            )
        )
    return TwinsResult(
        semester=q.semester,
        matched_items=matched,
        unknown_items=unknown,
        twins=twins,
        outcome_distribution=dist,
        suppressed=suppressed,
        neighbourhood=neighbourhood,
    )
