"""data: ensure the pilot branch (CSE) exists on a fresh production database

Migrations insert no rows and the seed refuses to run in production, so without this
every CSE endpoint would 404 / fail on a fresh deploy.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-09 18:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007"
down_revision: Union[str, Sequence[str], None] = "0006"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Idempotent: the dev seed may already have created this branch.
    op.execute(
        sa.text(
            "INSERT INTO branch (code, name) "
            "SELECT 'CSE', 'Computer Science and Engineering' "
            "WHERE NOT EXISTS (SELECT 1 FROM branch WHERE code = 'CSE')"
        )
    )


def downgrade() -> None:
    # Deliberate no-op: person, person_contact and import_batch rows reference the branch,
    # and removing it would orphan or destroy that data. The row is harmless to keep.
    pass
