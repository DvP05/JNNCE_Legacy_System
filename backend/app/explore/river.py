"""River of Paths: first project area -> first internship type -> first outcome.

Population = counted graduates (>= 1 outcome event) of the branch. Per stage,
values shared by fewer than K_MIN people fold into "Other"; an "Other" that is
itself below K_MIN is dropped with its people. Then links (stage 1->2, 2->3)
below K_MIN are first coarsened away: the smallest non-"Other" value touching a
sub-K link is folded into "Other" (every person, that stage) and links are
recounted, repeating. Folding is not withholding. Only sub-K links that remain
between "Other" nodes (or with no foldable end) are withheld, and, to a
fixpoint, every person on a withheld link is removed and counts recomputed.
node.people is computed from the retained people only, so flows are conserved
(in-links = out-links = node.people) and a withheld link cannot be recovered by
subtraction. ``hidden_links`` counts distinct links withheld by removal;
``total_people`` is the number of retained people (never the original
population).
"""

from collections import Counter, defaultdict

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.explore.schemas import RiverLink, RiverNode, RiverResult
from app.models import OUTCOME_KINDS, Branch, Entity, EntityKind, Event, EventKind, Person
from app.pathway.service import SEGMENT_NAMES, list_roles
from app.privacy import counted_person

OTHER = "Other"
NO_PROJECT = "No project yet"
NO_INTERNSHIP = "No internship"
UNLISTED = "Unlisted company"
HIGHER_STUDIES = "Higher studies"
OTHER_PATHS = "Other paths"
MAX_PROJECT_SEMESTER = 6


def build_river(
    rows: list[tuple[str, str, str]],
    k_min: int,
    role_keys: dict[str, str] | None = None,
) -> tuple[list[RiverNode], list[RiverLink], int]:
    """rows: one (stage1, stage2, stage3) label tuple per person."""
    role_keys = role_keys or {}
    folded = [list(r) for r in rows]
    for s in range(3):
        counts = Counter(r[s] for r in folded)
        for r in folded:
            if counts[r[s]] < k_min:
                r[s] = OTHER
    # an "Other" below K_MIN at any stage is dropped with its people
    for s in range(3):
        n_other = sum(1 for r in folded if r[s] == OTHER)
        if 0 < n_other < k_min:
            folded = [r for r in folded if r[s] != OTHER]

    def links_of(r):
        return ((1, r[0]), (2, r[1])), ((2, r[1]), (3, r[2]))

    def link_counts():
        return Counter(l for r in folded for l in links_of(r))

    # coarsen: fold the smallest non-Other node touching a sub-K link into "Other"
    while True:
        lc = link_counts()
        touched = Counter()
        for r in folded:
            for st in range(3):
                touched[(st + 1, r[st])] += 1
        cands = {
            n for l, p in lc.items() if p < k_min for n in l if n[1] != OTHER
        }
        if not cands:
            break
        stage, label = min(cands, key=lambda n: (touched[n], n[0], n[1]))
        for r in folded:
            if r[stage - 1] == label:
                r[stage - 1] = OTHER

    withheld: set = set()
    while True:
        link_people = link_counts()
        small = {l for l, p in link_people.items() if p < k_min}
        if not small:
            break
        withheld |= small
        folded = [r for r in folded if not (set(links_of(r)) & small)]
    hidden = len(withheld)

    node_people: Counter = Counter()
    for r in folded:
        for s in range(3):
            node_people[(s + 1, r[s])] += 1
    nodes_sorted = sorted(node_people, key=lambda n: (n[0], -node_people[n], n[1]))
    order = {n: i for i, n in enumerate(nodes_sorted)}
    nodes = [
        RiverNode(
            id=f"{s}:{label}", stage=s, label=label, people=node_people[(s, label)],
            role_key=role_keys.get(label) if s == 3 and label != OTHER else None,
        )
        for s, label in nodes_sorted
    ]
    links = [
        RiverLink(source=f"{a[0]}:{a[1]}", target=f"{b[0]}:{b[1]}", people=p)
        for (a, b), p in sorted(
            link_people.items(), key=lambda kv: (order[kv[0][0]], order[kv[0][1]])
        )
    ]
    return nodes, links, hidden


def _first(events: list[Event], by_semester: bool) -> Event | None:
    def key(e: Event):
        when = e.start_date or e.end_date
        sem = e.semester if by_semester else None
        return (
            (sem is None, sem if sem is not None else 0) if by_semester else (False, 0),
            when is None,
            when.toordinal() if when else 0,
            e.id,
        )

    return min(events, key=key) if events else None


def _person_rows(session: Session, branch_id: int) -> list[tuple[str, str, str]]:
    stmt = (
        select(Event, Entity)
        .join(Person, Person.id == Event.person_id)
        .outerjoin(Entity, Entity.id == Event.entity_id)
        .where(
            Person.branch_id == branch_id,
            counted_person(),
            Event.kind.in_(
                {EventKind.project, EventKind.internship, *OUTCOME_KINDS}
            ),
        )
    )
    by_person: dict[int, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    for ev, ent in session.execute(stmt).all():
        by_person[ev.person_id][ev.kind].append((ev, ent))

    org_ids = {
        ev.org_entity_id
        for kinds in by_person.values()
        for ev, _ in kinds.get(EventKind.internship, [])
        if ev.org_entity_id
    }
    segments = {
        e.id: e.segment
        for e in session.scalars(select(Entity).where(Entity.id.in_(org_ids)))
    }

    out: list[tuple[str, str, str]] = []
    for kinds in by_person.values():
        outs = [x for k in OUTCOME_KINDS for x in kinds.get(k, [])]
        if not outs:
            continue
        first_out = _first([e for e, _ in outs], by_semester=False)
        ent = next(en for e, en in outs if e.id == first_out.id)
        if first_out.kind == EventKind.higher_study:
            s3 = HIGHER_STUDIES
        elif first_out.kind == EventKind.job and ent is not None:
            s3 = ent.name
        else:
            s3 = OTHER_PATHS

        projects = [
            (e, en) for e, en in kinds.get(EventKind.project, [])
            if e.semester is not None and e.semester <= MAX_PROJECT_SEMESTER
        ]
        fp = _first([e for e, _ in projects], by_semester=True)
        s1 = NO_PROJECT
        if fp is not None:
            en = next(en for e, en in projects if e.id == fp.id)
            s1 = en.name if en is not None else NO_PROJECT

        interns = [e for e, _ in kinds.get(EventKind.internship, [])]
        fi = _first(interns, by_semester=True)
        s2 = NO_INTERNSHIP
        if fi is not None:
            seg = segments.get(fi.org_entity_id)
            s2 = SEGMENT_NAMES[seg.value] if seg is not None else UNLISTED
        out.append((s1, s2, s3))
    return out


def _role_keys(session: Session) -> dict[str, str]:
    return {
        e.name: e.key
        for e in session.scalars(select(Entity).where(Entity.kind == EntityKind.role))
    }


def river_for_branch(
    session: Session, branch_code: str, role_key: str | None = None
) -> RiverResult:
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        raise LookupError(f"unknown branch {branch_code!r}")
    if role_key is not None and role_key not in {
        r.key for r in list_roles(session, branch_code)
    }:
        raise LookupError(f"unknown role {role_key!r}")

    rows = _person_rows(session, branch.id)
    k = settings.k_min
    if len(rows) < k:
        return RiverResult(
            branch_code=branch.code, total_people=None, nodes=[], links=[],
            hidden_links=0, suppressed=True, highlight_role_key=role_key,
        )
    nodes, links, hidden = build_river(rows, k, _role_keys(session))
    total = sum(n.people for n in nodes if n.stage == 1)
    if total < k:
        return RiverResult(
            branch_code=branch.code, total_people=None, nodes=[], links=[],
            hidden_links=0, suppressed=True, highlight_role_key=role_key,
        )
    return RiverResult(
        branch_code=branch.code, total_people=total, nodes=nodes, links=links,
        hidden_links=hidden, suppressed=False, highlight_role_key=role_key,
    )
