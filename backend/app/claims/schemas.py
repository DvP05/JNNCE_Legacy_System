from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.models import Visibility


class ClaimLinkOut(BaseModel):
    url: str
    expires_at: datetime


class TokenIn(BaseModel):
    token: str


class ClaimPreviewOut(BaseModel):
    display_name: str
    batch_year: int
    branch_code: str
    events: int


class ClaimConfirm(BaseModel):
    token: str
    consent_profile_storage: Literal[True]
    confirm_adult: Literal[True]
    visibility: Visibility
    consent_public_listing: bool = False
