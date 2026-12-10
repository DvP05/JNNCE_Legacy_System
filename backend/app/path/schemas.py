from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator


class GapItem(BaseModel):
    list: Literal["courses", "internships", "skills", "project_domains"]
    key: str
    #: The vocabulary entity's id, so "Add to my roadmap" can post it as the step's entity_id.
    entity_id: int
    name: str
    people: int
    share: float
    has: bool
    in_roadmap: bool


class GapRadarResult(BaseModel):
    target_role_key: str | None
    target_role_name: str | None
    available: bool
    notice: str | None
    cohort_size: int | None
    items: list[GapItem]
    gaps: list[GapItem]
    top_gaps: list[GapItem]


class TargetBody(BaseModel):
    role_key: str


class RoadmapStepOut(BaseModel):
    id: int
    title: str
    entity_id: int | None
    kind: str | None
    status: Literal["planned", "doing", "done"]
    note: str | None
    position: int
    done_at: datetime | None


class RoadmapCreate(BaseModel):
    title: str
    entity_id: int | None = None
    kind: str | None = Field(default=None, max_length=20)
    note: str | None = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str) -> str:
        v = v.strip()
        if not v or len(v) > 120:
            raise ValueError("Give the step a title of up to 120 characters.")
        return v


class RoadmapPatch(BaseModel):
    title: str | None = None
    status: Literal["planned", "doing", "done"] | None = None
    note: str | None = Field(default=None, max_length=500)

    @field_validator("title")
    @classmethod
    def _title(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.strip()
        if not v or len(v) > 120:
            raise ValueError("Give the step a title of up to 120 characters.")
        return v


class MoveBody(BaseModel):
    direction: Literal["up", "down"]


class ShareStateOut(BaseModel):
    sharing: bool
    usn_known: bool
    usn_source: Literal["department", "you"] | None
    proctor_name: str | None
    notice: str | None


class ShareBody(BaseModel):
    sharing: bool
    usn: str | None = Field(default=None, max_length=40)
