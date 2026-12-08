from typing import Literal

from pydantic import BaseModel


class RiverNode(BaseModel):
    id: str
    stage: Literal[1, 2, 3]
    label: str
    people: int
    role_key: str | None = None


class RiverLink(BaseModel):
    source: str
    target: str
    people: int


class RiverResult(BaseModel):
    branch_code: str
    total_people: int | None
    nodes: list[RiverNode]
    links: list[RiverLink]
    hidden_links: int
    suppressed: bool
    highlight_role_key: str | None


class ConstellationNode(BaseModel):
    id: str
    kind: str
    key: str
    name: str
    people: int
    href: str | None = None


class ConstellationEdge(BaseModel):
    source: str
    target: str
    people: int


class ConstellationResult(BaseModel):
    branch_code: str
    nodes: list[ConstellationNode]
    edges: list[ConstellationEdge]
    hidden_edges: int
    suppressed: bool
