from typing import Annotated

from pydantic import BaseModel, Field, StringConstraints


class TwinQuery(BaseModel):
    branch_code: str
    semester: int = Field(ge=1, le=8)
    items: list[Annotated[str, StringConstraints(max_length=100)]] = Field(max_length=50)
    k: int = Field(default=5, ge=5, le=20)


class Twin(BaseModel):
    label: str
    person_id: int
    batch_year: int
    similarity: float  # 3dp
    shared: list[str]
    next_steps: list[str]
    outcomes: list[str]


class TwinsResult(BaseModel):
    semester: int
    matched_items: list[str]
    unknown_items: list[str]
    twins: list[Twin]
    outcome_distribution: dict[str, int] | None
    suppressed: bool
    neighbourhood: int | None = None
