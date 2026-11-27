import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Branch, Entity, Event, Person


def _person(session: Session) -> Person:
    branch = Branch(code="cse", name="Computer Science")
    session.add(branch)
    session.flush()
    person = Person(
        branch_id=branch.id, display_name="Asha Rao", batch_year=2024, visibility="public_campus"
    )
    session.add(person)
    session.flush()
    return person


def test_event_semester_out_of_range_rejected(session: Session) -> None:
    person = _person(session)
    entity = Entity(kind="course", key="dbms", name="DBMS")
    session.add(entity)
    session.flush()
    session.add(Event(person_id=person.id, kind="course", entity_id=entity.id, semester=9))
    with pytest.raises(IntegrityError):
        session.flush()


def test_entity_kind_key_unique(session: Session) -> None:
    session.add(Entity(kind="course", key="dbms", name="DBMS"))
    session.flush()
    session.add(Entity(kind="course", key="dbms", name="DBMS again"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_person_defaults(session: Session) -> None:
    person = _person(session)
    entity = Entity(kind="course", key="dbms", name="DBMS")
    session.add(entity)
    session.flush()
    event = Event(person_id=person.id, kind="course", entity_id=entity.id)
    session.add(event)
    session.flush()
    session.refresh(event)
    session.refresh(person)
    assert person.claimed is False
    assert person.created_at is not None
    assert event.verification == "self_reported"
    assert event.detail == {}


def test_channel_only_on_jobs(session: Session) -> None:
    person = _person(session)
    role = Entity(kind="role", key="sde", name="SDE")
    session.add(role)
    session.flush()
    session.add(Event(person_id=person.id, kind="job", entity_id=role.id, channel="ppo"))
    session.flush()
    session.add(Event(person_id=person.id, kind="internship", entity_id=role.id, channel="ppo"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_segment_only_on_companies(session: Session) -> None:
    session.add(Entity(kind="course", key="x", name="X", segment="gcc"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_entity_id_required_unless_other_outcome(session: Session) -> None:
    person = _person(session)
    session.add(Event(person_id=person.id, kind="other_outcome"))
    session.flush()
    session.add(Event(person_id=person.id, kind="course"))
    with pytest.raises(IntegrityError):
        session.flush()
