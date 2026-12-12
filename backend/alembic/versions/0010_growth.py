"""growth: person.card_slug / card_enabled, time_capsule_letter

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-12 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010"
down_revision: Union[str, Sequence[str], None] = "0009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("person", sa.Column("card_slug", sa.String(length=16), nullable=True))
    op.add_column(
        "person",
        sa.Column("card_enabled", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.create_unique_constraint("uq_person_card_slug", "person", ["card_slug"])

    op.create_table(
        "time_capsule_letter",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("author_person_id", sa.Integer(), nullable=False),
        sa.Column("role_entity_id", sa.Integer(), nullable=False),
        sa.Column("open_semester", sa.Integer(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "published", "rejected", name="letter_status",
                    native_enum=False, create_constraint=True, length=32),
            server_default="pending", nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_account_id", sa.Integer(), nullable=True),
        sa.CheckConstraint("open_semester BETWEEN 1 AND 8",
                           name="ck_time_capsule_letter_semester"),
        sa.ForeignKeyConstraint(["author_person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_entity_id"], ["entity.id"]),
        sa.ForeignKeyConstraint(["decided_by_account_id"], ["account.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_time_capsule_letter_role_status", "time_capsule_letter",
                    ["role_entity_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_time_capsule_letter_role_status", table_name="time_capsule_letter")
    op.drop_table("time_capsule_letter")
    op.drop_constraint("uq_person_card_slug", "person", type_="unique")
    op.drop_column("person", "card_enabled")
    op.drop_column("person", "card_slug")
