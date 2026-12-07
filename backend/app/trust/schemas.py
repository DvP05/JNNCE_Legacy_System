from datetime import datetime
from typing import Literal

from pydantic import BaseModel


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
    token: str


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
