from pydantic import BaseModel


class CardOut(BaseModel):
    display_name: str
    batch_year: int
    branch_short: str
    outcome_kind: str
    role_name: str | None = None
    company_name: str | None = None
    program_name: str | None = None
    juniors: int | None = None
    slug: str


class MyCardOut(BaseModel):
    eligible: bool
    enabled: bool
    reason: str | None = None
    url: str | None = None
    card: CardOut | None = None


class CardEnabledBody(BaseModel):
    enabled: bool
