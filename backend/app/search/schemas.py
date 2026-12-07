from pydantic import BaseModel

from app.models import EntityKind


class SearchHit(BaseModel):
    kind: EntityKind
    key: str
    name: str
    people: int | None
    href: str | None
