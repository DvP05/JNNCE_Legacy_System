"""trust model: person origin/verification, vouch, single_use_link, role_explainer

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-29 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004"
down_revision: Union[str, Sequence[str], None] = "0003"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "person",
        sa.Column(
            "origin",
            sa.Enum("seed", "import", "self_service", name="person_origin",
                    native_enum=False, create_constraint=True, length=32),
            server_default="self_service",
            nullable=False,
        ),
    )
    # Every pre-existing row predates self-service sign-up: treat as seed data.
    op.execute("UPDATE person SET origin = 'seed'")
    op.add_column(
        "person", sa.Column("verified_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "person", sa.Column("verified_by_account_id", sa.Integer(), nullable=True)
    )
    op.create_foreign_key(
        "person_verified_by_account_id_fkey", "person", "account",
        ["verified_by_account_id"], ["id"], ondelete="SET NULL",
    )

    op.create_table(
        "vouch",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("voucher_person_id", sa.Integer(), nullable=False),
        sa.Column("vouchee_person_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("voucher_person_id <> vouchee_person_id",
                           name="ck_vouch_not_self"),
        sa.ForeignKeyConstraint(["voucher_person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["vouchee_person_id"], ["person.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_vouch_active_pair", "vouch", ["voucher_person_id", "vouchee_person_id"],
        unique=True, postgresql_where=sa.text("withdrawn_at IS NULL"),
    )
    op.create_index("ix_vouch_vouchee_person_id", "vouch", ["vouchee_person_id"])
    op.create_index("ix_vouch_voucher_person_id", "vouch", ["voucher_person_id"])

    op.create_table(
        "single_use_link",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column(
            "purpose",
            sa.Enum("vouch", "claim", name="link_purpose", native_enum=False,
                    create_constraint=True, length=32),
            nullable=False,
        ),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("created_by_account_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_by_account_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_account_id"], ["account.id"],
                                ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["used_by_account_id"], ["account.id"],
                                ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index("ix_single_use_link_person_purpose", "single_use_link",
                    ["person_id", "purpose"])

    op.create_table(
        "role_explainer",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("role_entity_id", sa.Integer(), nullable=False),
        sa.Column("author_person_id", sa.Integer(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column(
            "status",
            sa.Enum("pending", "published", "rejected", name="explainer_status",
                    native_enum=False, create_constraint=True, length=32),
            server_default="pending",
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_account_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["role_entity_id"], ["entity.id"]),
        sa.ForeignKeyConstraint(["author_person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["decided_by_account_id"], ["account.id"],
                                ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_role_explainer_live", "role_explainer",
        ["author_person_id", "role_entity_id"], unique=True,
        postgresql_where=sa.text("status <> 'rejected'"),
    )
    op.create_index("ix_role_explainer_role_status", "role_explainer",
                    ["role_entity_id", "status"])


def downgrade() -> None:
    op.drop_index("ix_role_explainer_role_status", table_name="role_explainer")
    op.drop_index("uq_role_explainer_live", table_name="role_explainer")
    op.drop_table("role_explainer")
    op.drop_index("ix_single_use_link_person_purpose", table_name="single_use_link")
    op.drop_table("single_use_link")
    op.drop_index("ix_vouch_voucher_person_id", table_name="vouch")
    op.drop_index("ix_vouch_vouchee_person_id", table_name="vouch")
    op.drop_index("uq_vouch_active_pair", table_name="vouch")
    op.drop_table("vouch")
    op.drop_constraint("person_verified_by_account_id_fkey", "person", type_="foreignkey")
    op.drop_column("person", "verified_by_account_id")
    op.drop_column("person", "verified_at")
    op.drop_constraint("person_origin", "person", type_="check")
    op.drop_column("person", "origin")
