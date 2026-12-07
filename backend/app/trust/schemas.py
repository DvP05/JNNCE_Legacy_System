from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class TrustOut(BaseModel):
    counted: bool
    via: Literal["seed", "import", "staff", "vouch"] | None
    vouches_received: int
    vouches_given: int
    open_links: int


class VouchLinkOut(BaseModel):
    url: str
    expires_at: datetime


class TokenIn(BaseModel):
    token: str = Field(max_length=128)


class PreviewOut(BaseModel):
    display_name: str
    batch_year: int
    branch_code: str


class StatusOut(BaseModel):
    status: str


class VouchGivenOut(BaseModel):
    vouch_id: int
    display_name: str
    batch_year: int
    created_at: datetime


class StaffPersonOut(BaseModel):
    person_id: int
    display_name: str
    batch_year: int
    branch_code: str
    origin: Literal["seed", "import", "self_service"]
    email: str | None
    counted: bool
    via: Literal["seed", "import", "staff", "vouch"] | None
    created_at: datetime
