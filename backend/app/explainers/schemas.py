from datetime import datetime

from pydantic import BaseModel

from app.models import ExplainerStatus


class ExplainerOut(BaseModel):
    """Public, published explainer. The author is named only if they opted in."""

    id: int
    role_key: str
    author_label: str
    author_batch_year: int
    body: str
    published_at: datetime


class ExplainerIn(BaseModel):
    role_key: str
    body: str


class RoleOption(BaseModel):
    role_key: str
    role_name: str


class MyExplainerOut(BaseModel):
    id: int
    role_key: str
    role_name: str
    body: str
    status: ExplainerStatus
    created_at: datetime
    decided_at: datetime | None


class StaffExplainerOut(MyExplainerOut):
    author_person_id: int
    author_display_name: str
    author_batch_year: int
    email: str | None
