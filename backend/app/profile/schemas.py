from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy.orm import Session

from app.models import Branch, ConsentPurpose, Person, Visibility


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
