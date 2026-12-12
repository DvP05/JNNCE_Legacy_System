"""What a proctor (or staff looking through that proctor's eyes) sees.

Sharing is re-read on every call; nothing is cached, so a withdrawal hides the
student on the very next request. A non-sharing mentee shows only the sheet's own
name and batch plus the proctor's own discussion date.
"""

from datetime import UTC, datetime, timedelta
from typing import Literal

from pydantic import BaseModel
from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from app.models import Person, PersonContact, ProctorMentee, StepStatus
from app.path.gap_radar import gap_radar
from app.path.roadmap import last_path_update, list_steps, step_out
from app.path.schemas import GapItem, GapRadarResult, RoadmapStepOut
from app.path.sharing import is_sharing
from app.proctor.matching import matched_person

TOO_FEW = "Target has too few seniors yet"
MenteeFilter = Literal["shared", "not_shared", "not_discussed_30d"]


class MenteeRow(BaseModel):
    mentee_id: int
    mentee_name: str
    batch_year: int | None
    shared: bool
    display_name: str | None = None
    target_role_name: str | None = None
    target_note: str | None = None
    top_gaps: list[GapItem] | None = None
    steps_done: int | None = None
    steps_total: int | None = None
    last_updated: datetime | None = None
    last_discussed_at: datetime | None = None


class StaffMenteeRow(MenteeRow):
    """Staff lens only. Proctors never learn how a match was made."""

    typed_usn_match: bool = False


class MenteeDetail(BaseModel):
    row: MenteeRow
    radar: GapRadarResult | None
    roadmap: list[RoadmapStepOut] | None


def sharing_person(session: Session, mentee: ProctorMentee) -> Person | None:
    """The matched student, only while they share with their proctor."""
    person = matched_person(session, mentee)
    if person is None or not is_sharing(session, person.id):
        return None
    return person


def _hidden_row(mentee: ProctorMentee) -> MenteeRow:
    return MenteeRow(
        mentee_id=mentee.id, mentee_name=mentee.mentee_name,
        batch_year=mentee.mentee_batch_year, shared=False,
        last_discussed_at=mentee.last_discussed_at,
    )


def _build(session: Session, mentee: ProctorMentee) -> MenteeDetail:
    person = sharing_person(session, mentee)
    if person is None:
        return MenteeDetail(row=_hidden_row(mentee), radar=None, roadmap=None)
    radar = gap_radar(session, person)
    steps = list_steps(session, person.id)
    row = MenteeRow(
        mentee_id=mentee.id, mentee_name=mentee.mentee_name,
        batch_year=mentee.mentee_batch_year, shared=True,
        display_name=person.display_name,
        target_role_name=radar.target_role_name,
        target_note=TOO_FEW if radar.target_role_key is not None and not radar.available else None,
        top_gaps=radar.top_gaps,
        steps_done=sum(1 for s in steps if s.status == StepStatus.done),
        steps_total=len(steps),
        last_updated=last_path_update(session, person.id),
        last_discussed_at=mentee.last_discussed_at,
    )
    return MenteeDetail(row=row, radar=radar, roadmap=[step_out(s) for s in steps])


def mentee_rows(
    session: Session, proctor_id: int, filter: MenteeFilter | None = None
) -> list[MenteeRow]:
    mentees = session.scalars(
        select(ProctorMentee)
        .where(ProctorMentee.proctor_id == proctor_id)
        .order_by(ProctorMentee.mentee_name, ProctorMentee.id)
    ).all()
    cutoff = datetime.now(UTC) - timedelta(days=30)
    rows = []
    for m in mentees:
        if filter == "not_discussed_30d" and m.last_discussed_at is not None and m.last_discussed_at >= cutoff:
            continue
        row = _build(session, m).row
        if filter == "shared" and not row.shared:
            continue
        if filter == "not_shared" and row.shared:
            continue
        rows.append(row)
    return rows


def own_mentee(session: Session, proctor_id: int, mentee_id: int) -> ProctorMentee | None:
    return session.scalar(
        select(ProctorMentee).where(
            ProctorMentee.id == mentee_id, ProctorMentee.proctor_id == proctor_id
        )
    )


def mentee_detail(session: Session, mentee: ProctorMentee) -> MenteeDetail:
    return _build(session, mentee)


def typed_usn_person(session: Session, mentee: ProctorMentee) -> Person | None:
    """The sharing match, only if it came through a typed USN (no department contact)."""
    person = sharing_person(session, mentee)
    if person is None:
        return None
    if session.scalar(select(exists().where(PersonContact.person_id == person.id))):
        return None
    return person


def staff_mentee_rows(
    session: Session, proctor_id: int, filter: MenteeFilter | None = None
) -> list[StaffMenteeRow]:
    rows = mentee_rows(session, proctor_id, filter)
    mentees = {
        m.id: m
        for m in session.scalars(
            select(ProctorMentee).where(ProctorMentee.proctor_id == proctor_id)
        )
    }
    return [
        StaffMenteeRow(
            **r.model_dump(),
            typed_usn_match=r.shared and typed_usn_person(session, mentees[r.mentee_id]) is not None,
        )
        for r in rows
    ]
