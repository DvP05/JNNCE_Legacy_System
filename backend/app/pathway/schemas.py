from pydantic import BaseModel

from app.explainers.schemas import ExplainerOut


class PatternRow(BaseModel):
    key: str
    name: str
    people: int
    share: float  # people / cohort_size, 2dp


class SeniorCard(BaseModel):
    person_id: int
    display_name: str
    batch_year: int
    current_title: str | None
    company: str | None


class PathwayResult(BaseModel):
    branch_code: str
    role_key: str
    role_name: str
    cohort_size: int | None  # None when below K_MIN
    suppressed: bool
    verified_only: bool
    courses: list[PatternRow]
    internships: list[PatternRow]
    skills: list[PatternRow]
    project_domains: list[PatternRow]
    entry_channels: list[PatternRow]
    company_segments: list[PatternRow]
    ppo_companies: list[PatternRow]
    hidden_rows: dict[str, int]  # rows withheld (< K_MIN people), per list
    seniors: list[SeniorCard]
    explainers: list[ExplainerOut] = []


class RoleSummary(BaseModel):
    key: str
    name: str
    people: int | None  # None when below K_MIN
