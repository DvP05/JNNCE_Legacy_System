"""Path Twins: IDF-weighted Jaccard over semester snapshots of graduated seniors.

Queries never create entities. ``aggregate_only`` people are never named.
"""

import math
from collections import defaultdict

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
from app.twins.schemas import Twin, TwinQuery, TwinsResult

MAX_NEXT_STEPS = 5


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


def _resolve_items(session: Session, items: list[str]):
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


def path_twins(
    session: Session, q: TwinQuery, exclude_person_id: int | None = None
) -> TwinsResult:
    branch = session.scalar(select(Branch).where(Branch.code == q.branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {q.branch_code!r}")

    s_ids, matched, unknown = _resolve_items(session, q.items)

    def result(twins: list[Twin], pids: list[int] = ()) -> TwinsResult:
        suppressed = len(twins) < settings.k_min
        dist: dict[str, int] | None = None
        if not suppressed:
            counts: dict[str, int] = defaultdict(int)
            for pid in pids:
                label = latest_outcome_label(session, pid)
                if label is not None:
                    counts[label] += 1
            dist = dict(sorted(counts.items(), key=lambda kv: (-kv[1], kv[0])))
        return TwinsResult(
            semester=q.semester,
            matched_items=matched,
            unknown_items=unknown,
            twins=twins,
            outcome_distribution=dist,
            suppressed=suppressed,
        )

    if not s_ids:
        return result([])

    # Candidates: branch people with at least one outcome event.
    cand_stmt = (
        select(Person.id)
        .where(
            Person.branch_id == branch.id,
            select(Event.id)
            .where(Event.person_id == Person.id, Event.kind.in_(OUTCOME_KINDS))
            .exists(),
        )
    )
    if exclude_person_id is not None:
        cand_stmt = cand_stmt.where(Person.id != exclude_person_id)
    candidates = set(session.scalars(cand_stmt))
    n = len(candidates)
    if n == 0:
        return result([])

    # One query for all snapshot pairs (event entity + event skills).
    in_scope = (
        Event.semester.is_not(None),
        Event.semester <= q.semester,
        Event.kind.not_in(OUTCOME_KINDS),  # leak guard: outcomes never enter a snapshot
        Event.person_id.in_(candidates),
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

    df: dict[int, int] = defaultdict(int)
    for snap in snaps.values():
        for e in snap:
            df[e] += 1

    def weight(e: int) -> float:
        return math.log(1 + n / max(df.get(e, 0), 1))

    scored: list[tuple[float, int, set[int]]] = []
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
            scored.append((sim, pid, inter))
    scored.sort(key=lambda x: (-x[0], x[1]))
    top = scored[: q.k]

    twins: list[Twin] = []
    for sim, pid, inter in top:
        p = session.get(Person, pid)
        names = {
            e.id: e.name for e in session.scalars(select(Entity).where(Entity.id.in_(inter)))
        }
        # the same name can belong to entities of different kinds: list it once
        shared = list(
            dict.fromkeys(
                names[e] for e in sorted(inter, key=lambda e: (-weight(e), names[e]))
            )
        )
        steps = session.execute(
            select(Event.title, Entity.name)
            .outerjoin(Entity, Entity.id == Event.entity_id)
            .where(Event.person_id == pid, Event.semester > q.semester)
            .order_by(Event.semester, Event.id)
            .limit(MAX_NEXT_STEPS * 4)
        ).all()
        next_steps = [t or nm for t, nm in steps if (t or nm)][:MAX_NEXT_STEPS]
        outcomes = [
            lbl for ev in _outcome_events(session, pid) if (lbl := _label(session, ev))
        ]
        public = p.visibility == Visibility.public_campus
        twins.append(
            Twin(
                label=p.display_name if public else f"A {p.batch_year} graduate",
                person_id=p.id if public else None,
                batch_year=p.batch_year,
                similarity=round(sim, 3),
                shared=shared,
                next_steps=next_steps,
                outcomes=outcomes,
            )
        )
    return result(twins, [pid for _, pid, _ in top])
