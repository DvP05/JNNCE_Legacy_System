"""data: the pilot branch is CSE (Data Science); update its display name

The branch code stays 'CSE' (an opaque key); only the name people see changes.

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-10 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0009"
down_revision: Union[str, Sequence[str], None] = "0008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_NAME = "Computer Science and Engineering"
NEW_NAME = "Computer Science and Engineering (Data Science)"


def upgrade() -> None:
    op.execute(
        sa.text("UPDATE branch SET name = :name WHERE code = 'CSE'").bindparams(name=NEW_NAME)
    )


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE branch SET name = :name WHERE code = 'CSE'").bindparams(name=OLD_NAME)
    )
