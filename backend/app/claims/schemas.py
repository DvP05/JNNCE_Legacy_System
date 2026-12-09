from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models import LinkSendMode, Visibility
from app.profile.schemas import PersonOut


class ClaimLinkOut(BaseModel):
    url: str
    expires_at: datetime


class TokenIn(BaseModel):
    token: str = Field(max_length=128)


class ClaimPreviewOut(BaseModel):
    display_name: str
    batch_year: int
    branch_code: str
    events: int
    needs_usn: bool


class ClaimConfirmIn(BaseModel):
    token: str = Field(max_length=128)
    consent_profile_storage: Literal[True]
    confirm_adult: Literal[True]
    visibility: Visibility
    consent_public_listing: bool = False
    usn: str | None = Field(default=None, max_length=32)



class ClaimConfirmOut(BaseModel):
    status: Literal["claimed", "pending"]
    person: PersonOut


class ClaimRequestOut(BaseModel):
    """Staff-only: carries the claimant's email."""

    id: int
    person_id: int
    display_name: str
    batch_year: int
    claimant_email: str
    send_mode: LinkSendMode
    usn_matched: bool
    email_matched: bool
    created_at: datetime
