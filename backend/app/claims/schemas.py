from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models import Visibility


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


class ClaimConfirm(BaseModel):
    token: str = Field(max_length=128)
    consent_profile_storage: Literal[True]
    confirm_adult: Literal[True]
    visibility: Visibility
    consent_public_listing: bool = False
