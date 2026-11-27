import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.entities import add_alias, normalize_key, resolve_entity
from app.models import Entity, EntityKind


def test_normalize_variants() -> None:
    assert (
        normalize_key("Machine Learning ")
        == normalize_key("machine-learning")
        == normalize_key("MACHINE  learning")
        == "machine-learning"
    )
    assert normalize_key("C++") == "cpp"
    assert normalize_key("C#") == "csharp"
    assert normalize_key("Node.js") == "node-js"


@pytest.mark.parametrize("raw", ["", "   ", "---", "!!"])
def test_normalize_empty_raises(raw: str) -> None:
    with pytest.raises(ValueError):
        normalize_key(raw)


def test_resolve_is_idempotent(session: Session) -> None:
    a = resolve_entity(session, EntityKind.skill, "Machine Learning")
    b = resolve_entity(session, EntityKind.skill, "machine learning")
    assert a.id is not None and a.id == b.id
    assert a.name == "Machine Learning"
    assert session.scalar(select(func.count()).select_from(Entity)) == 1


def test_alias_resolves_to_canonical(session: Session) -> None:
    ml = resolve_entity(session, EntityKind.skill, "Machine Learning")
    add_alias(session, "skill", "ML", ml)
    assert resolve_entity(session, "skill", "ml").id == ml.id
    assert session.scalar(select(func.count()).select_from(Entity)) == 1


def test_same_key_different_kind_distinct(session: Session) -> None:
    r = resolve_entity(session, EntityKind.role, "Data Science")
    s = resolve_entity(session, EntityKind.skill, "Data Science")
    assert r.id != s.id
