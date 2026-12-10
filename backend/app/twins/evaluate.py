"""Leave-one-out evaluation of Path Twins against a most-common-outcome baseline.

For each graduated person P with a non-empty snapshot at ``semester``, P's snapshot
entity names are sent to ``rank_candidates`` (excluding P, all visibilities) and the modal
latest-outcome label of the top-k candidates is the prediction. The baseline always predicts the most
common label among all other graduated people.

Caveats: names are resolved back to entities by normalized key across all kinds (and
aliases), so the query is close to, but not exactly, P's own id set. ``TwinQuery.items``
is capped at 50, so larger snapshots are truncated to the first 50 names in sorted order.
"""

import argparse
from collections import Counter, defaultdict

from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE
from app.models import OUTCOME_KINDS, Branch, Entity, Event, EventSkill, Person
from app.privacy import counted_person
from app.twins.service import resolve_items, latest_outcome_label, rank_candidates

MAX_ITEMS = 50


class TwinsEval(BaseModel):
    semester: int
    n: int
    hit_rate: float
    baseline_rate: float


def _mode(counts: Counter) -> str | None:
    """Most common label; ties go to the alphabetically first."""
    best = None
    for label, c in counts.items():
        if c <= 0:
            continue
        if best is None or c > best[1] or (c == best[1] and label < best[0]):
            best = (label, c)
    return best[0] if best else None


def _snapshot_names(session: Session, person_ids: list[int], semester: int) -> dict[int, list[str]]:
    in_scope = (
        Event.person_id.in_(person_ids),
        Event.semester.is_not(None),
        Event.semester <= semester,
        Event.kind.not_in(OUTCOME_KINDS),  # leak guard
    )
    direct = select(Event.person_id, Entity.name).join(Entity, Entity.id == Event.entity_id).where(
        *in_scope
    )
    skills = (
        select(Event.person_id, Entity.name)
        .join(EventSkill, EventSkill.event_id == Event.id)
        .join(Entity, Entity.id == EventSkill.entity_id)
        .where(*in_scope)
    )
    names: dict[int, set[str]] = defaultdict(set)
    for pid, name in session.execute(direct.union(skills)):
        names[pid].add(name)
    return {pid: sorted(v)[:MAX_ITEMS] for pid, v in names.items()}


def evaluate_twins(session: Session, branch_code: str, semester: int, k: int = 5) -> TwinsEval:
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {branch_code!r}")

    graduated = list(
        session.scalars(
            select(Person.id)
            .where(
                Person.branch_id == branch.id,
                counted_person(),
                select(Event.id)
                .where(Event.person_id == Person.id, Event.kind.in_(OUTCOME_KINDS))
                .exists(),
            )
            .order_by(Person.id)
        )
    )
    labels = {pid: latest_outcome_label(session, pid) for pid in graduated}
    labels = {pid: lbl for pid, lbl in labels.items() if lbl is not None}
    totals = Counter(labels.values())
    snaps = _snapshot_names(session, list(labels), semester)

    n = hits = base_hits = 0
    for pid, own in labels.items():
        items = snaps.get(pid)
        if not items:
            continue
        n += 1
        s_ids, _, _ = resolve_items(session, items)
        top = rank_candidates(session, branch.id, s_ids, semester, exclude_person_id=pid)[:k]
        votes = Counter(
            lbl for c in top if (lbl := latest_outcome_label(session, c.person_id)) is not None
        )
        if _mode(votes) == own:
            hits += 1
        others = totals.copy()
        others[own] -= 1
        if _mode(others) == own:
            base_hits += 1

    if n == 0:
        return TwinsEval(semester=semester, n=0, hit_rate=0.0, baseline_rate=0.0)
    return TwinsEval(
        semester=semester,
        n=n,
        hit_rate=round(hits / n, 3),
        baseline_rate=round(base_hits / n, 3),
    )


def main() -> None:
    ap = argparse.ArgumentParser(description="Leave-one-out evaluation of Path Twins")
    ap.add_argument("--semester", type=int, required=True)
    ap.add_argument("--branch", default=PILOT_BRANCH_CODE)
    ap.add_argument("--k", type=int, default=5)
    a = ap.parse_args()
    from app.db import SessionLocal

    with SessionLocal() as session:
        r = evaluate_twins(session, a.branch, a.semester, a.k)
    print(f"semester={r.semester} n={r.n} hit_rate={r.hit_rate} baseline={r.baseline_rate}")


if __name__ == "__main__":
    main()
