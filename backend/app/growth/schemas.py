from datetime import datetime

from pydantic import BaseModel, Field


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


class LetterIn(BaseModel):
    role_key: str
    open_semester: int = Field(ge=1, le=8)
    body: str


class LetterOut(BaseModel):
    id: int
    role_key: str
    role_name: str
    open_semester: int
    body: str
    status: str
    created_at: datetime


class LetterRoleOut(BaseModel):
    role_key: str
    role_name: str


class ReaderLetterOut(BaseModel):
    id: int
    open_semester: int
    body: str
    byline: str


class ReaderLettersOut(BaseModel):
    letters: list[ReaderLetterOut]
    teaser: str | None = None
    note: str | None = None


class StaffLetterOut(BaseModel):
    id: int
    role_key: str
    role_name: str
    open_semester: int
    body: str
    status: str
    created_at: datetime
    decided_at: datetime | None
    author_person_id: int
    author_display_name: str
    author_batch_year: int
    email: str | None
