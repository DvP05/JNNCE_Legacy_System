from typing import Literal

from pydantic import BaseModel


class GapItem(BaseModel):
    list: Literal["courses", "internships", "skills", "project_domains"]
    key: str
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
