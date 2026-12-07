"""Entity normalisation and resolution.

Every course/skill/company/role name passes through ``normalize_key`` so that
spelling variants and registered aliases collapse to a single ``Entity``.
Functions here flush but never commit: callers own the transaction.
"""

import unicodedata

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Entity, EntityAlias, EntityKind

_SPECIAL_KEYS = {"c++": "cpp", "c#": "csharp"}


def normalize_key(raw: str) -> str:
    """Derive the vocabulary key for a name.

    NFKC folds compatibility forms (full-width letters), casefold lowercases
    across scripts. We keep characters in Unicode categories L (letters),
    M (marks) and N (numbers); marks must be kept because Kannada and other
    Indic scripts write vowel signs and the virama as category M, so dropping
    them would corrupt words. Every other run collapses to a single "-".
    ASCII input yields the same keys as the earlier ASCII-only rule.
    """
    text = unicodedata.normalize("NFKC", raw).casefold().strip()
    if text in _SPECIAL_KEYS:
        return _SPECIAL_KEYS[text]
    parts: list[str] = []
    for ch in text:
        if unicodedata.category(ch)[0] in "LMN":
            parts.append(ch)
        elif parts and parts[-1] != "-":
            parts.append("-")
    key = "".join(parts).strip("-")
    if not key:
        raise ValueError(f"cannot derive an entity key from {raw!r}")
    return key


def resolve_entity(session: Session, kind: EntityKind, raw_name: str) -> Entity:
    kind = EntityKind(kind)
    key = normalize_key(raw_name)

    alias = session.scalar(
        select(EntityAlias).where(EntityAlias.kind == kind, EntityAlias.alias_key == key)
    )
    if alias is not None:
        entity = session.get(Entity, alias.entity_id)
        if entity is not None:
            return entity

    entity = session.scalar(select(Entity).where(Entity.kind == kind, Entity.key == key))
    if entity is None:
        entity = Entity(kind=kind, key=key, name=raw_name.strip())
        session.add(entity)
        session.flush()
    return entity


def add_alias(session: Session, kind: EntityKind, alias: str, entity: Entity) -> None:
    kind = EntityKind(kind)
    alias_key = normalize_key(alias)
    if alias_key == entity.key and kind == entity.kind:
        return
    existing = session.scalar(
        select(EntityAlias).where(EntityAlias.kind == kind, EntityAlias.alias_key == alias_key)
    )
    if existing is not None:
        if existing.entity_id != entity.id:
            raise ValueError(f"alias {alias!r} already points to another {kind} entity")
        return
    session.add(EntityAlias(kind=kind, alias_key=alias_key, entity_id=entity.id))
    session.flush()
