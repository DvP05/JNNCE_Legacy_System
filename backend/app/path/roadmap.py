from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Entity, Person, RoadmapStep, StepStatus, StudentTarget
from app.path.schemas import RoadmapCreate, RoadmapPatch, RoadmapStepOut
from app.path.students import PathError

MAX_STEPS = 30


def step_out(s: RoadmapStep) -> RoadmapStepOut:
    return RoadmapStepOut(
        id=s.id, title=s.title, entity_id=s.entity_id, kind=s.kind,
        status=s.status.value, note=s.note, position=s.position, done_at=s.done_at,
    )


def list_steps(session: Session, person_id: int) -> list[RoadmapStep]:
    return list(
        session.scalars(
            select(RoadmapStep)
            .where(RoadmapStep.person_id == person_id)
            .order_by(RoadmapStep.position, RoadmapStep.id)
        )
    )


def last_path_update(session: Session, person_id: int) -> datetime | None:
    target = session.scalar(
        select(StudentTarget.updated_at).where(StudentTarget.person_id == person_id)
    )
    steps = session.scalar(
        select(func.max(RoadmapStep.updated_at)).where(RoadmapStep.person_id == person_id)
    )
    times = [t for t in (target, steps) if t is not None]
    return max(times) if times else None


def _own(session: Session, person: Person, step_id: int) -> RoadmapStep:
    step = session.scalar(
        select(RoadmapStep).where(RoadmapStep.id == step_id, RoadmapStep.person_id == person.id)
    )
    if step is None:
        raise PathError(404, "Step not found.")
    return step


def add_step(session: Session, person: Person, body: RoadmapCreate) -> RoadmapStep:
    # Lock the person row so concurrent adds cannot exceed the cap or duplicate an entity.
    session.execute(select(Person.id).where(Person.id == person.id).with_for_update())
    steps = list_steps(session, person.id)
    if len(steps) >= MAX_STEPS:
        raise PathError(422, "Your roadmap can hold 30 steps.")
    if body.entity_id is not None:
        if session.get(Entity, body.entity_id) is None:
            raise PathError(422, "Pick something from the list.")
        if any(s.entity_id == body.entity_id for s in steps):
            raise PathError(409, "Already in your roadmap.")
    step = RoadmapStep(
        person_id=person.id, title=body.title, entity_id=body.entity_id, kind=body.kind,
        note=body.note, position=(steps[-1].position + 1) if steps else 0,
        status=StepStatus.planned,
    )
    session.add(step)
    session.flush()
    return step


def patch_step(session: Session, person: Person, step_id: int, body: RoadmapPatch) -> RoadmapStep:
    step = _own(session, person, step_id)
    fields = body.model_fields_set
    if "title" in fields and body.title is not None:
        step.title = body.title
    if "note" in fields:
        step.note = body.note
    if "status" in fields and body.status is not None:
        new = StepStatus(body.status)
        if new == StepStatus.done and step.status != StepStatus.done:
            step.done_at = datetime.now(UTC)
        elif new != StepStatus.done:
            step.done_at = None
        step.status = new
    step.updated_at = func.now()
    session.flush()
    session.refresh(step)
    return step


def move_step(session: Session, person: Person, step_id: int, direction: str) -> None:
    step = _own(session, person, step_id)
    steps = list_steps(session, person.id)
    i = next(n for n, s in enumerate(steps) if s.id == step.id)
    j = i - 1 if direction == "up" else i + 1
    if 0 <= j < len(steps):
        steps[i], steps[j] = steps[j], steps[i]
    for n, s in enumerate(steps):
        if s.position != n:
            s.position = n
            s.updated_at = func.now()
    session.flush()


def delete_step(session: Session, person: Person, step_id: int) -> None:
    session.delete(_own(session, person, step_id))
    session.flush()
