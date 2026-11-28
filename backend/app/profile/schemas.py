from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints, model_validator
from sqlalchemy.orm import Session

from app.entities import normalize_key
from app.models import (
    OUTCOME_KINDS,
    Branch,
    Channel,
    ConsentPurpose,
    EventKind,
    Person,
    Verification,
    Visibility,
)


class PersonOut(BaseModel):
    id: int
    display_name: str
    batch_year: int
    branch_code: str
    visibility: Visibility


def person_out(session: Session, person: Person) -> PersonOut:
    branch = session.get(Branch, person.branch_id)
    return PersonOut(
        id=person.id,
        display_name=person.display_name,
        batch_year=person.batch_year,
        branch_code=branch.code if branch else "",
        visibility=person.visibility,
    )


class ProfileCreate(BaseModel):
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
    batch_year: int = Field(ge=1990, le=2035)
    branch_code: str
    visibility: Visibility
    consent_profile_storage: Literal[True]
    confirm_adult: Literal[True]
    consent_public_listing: bool = False


class ProfilePatch(BaseModel):
    display_name: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)] | None
    ) = None
    visibility: Visibility | None = None
    consent_public_listing: bool | None = None


class ConsentOut(BaseModel):
    purpose: ConsentPurpose
    policy_version: str
    granted_at: datetime
    withdrawn_at: datetime | None


_Name120 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
_Skill = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
_Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class EventIn(BaseModel):
    kind: EventKind
    name: _Name120 | None = None
    org_name: _Name120 | None = None
    title: _Title | None = None
    semester: int | None = Field(default=None, ge=1, le=8)
    start_date: date | None = None
    end_date: date | None = None
    skills: list[_Skill] = Field(default_factory=list, max_length=10)
    channel: Channel | None = None

    @model_validator(mode="after")
    def _check(self) -> "EventIn":
        for label, raw in (
            [("name", self.name), ("org_name", self.org_name)]
            + [("skills", sk) for sk in self.skills]
        ):
            if raw is not None:
                try:
                    normalize_key(raw)
                except ValueError:
                    raise ValueError(f"{label} must contain letters or digits") from None
        if self.org_name and self.kind not in (EventKind.internship, EventKind.job):
            raise ValueError("org_name is only allowed for internship and job")
        if self.kind == EventKind.other_outcome and self.name:
            raise ValueError("name is not allowed for other_outcome")
        if self.kind == EventKind.other_outcome:
            if not self.title:
                raise ValueError("title is required for other_outcome")
        elif not self.name:
            raise ValueError("name is required")
        if self.kind in (EventKind.internship, EventKind.job) and not self.org_name:
            raise ValueError("org_name is required for internship and job")
        if self.channel is not None and self.kind != EventKind.job:
            raise ValueError("channel is only allowed for job")
        if self.kind in OUTCOME_KINDS and self.semester is not None:
            raise ValueError("outcome events must not set semester")
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("end_date must not be before start_date")
        return self


class EventOut(BaseModel):
    id: int
    kind: EventKind
    name: str | None
    org_name: str | None
    title: str | None
    semester: int | None
    start_date: date | None
    end_date: date | None
    skills: list[str]
    channel: Channel | None
    verification: Verification
