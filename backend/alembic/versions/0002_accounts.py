"""accounts, login tokens, consent ledger fields

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-28 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "account",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column(
            "role",
            sa.Enum("member", "staff", name="account_role", native_enum=False,
                    create_constraint=True, length=32),
            server_default="member",
            nullable=False,
        ),
        sa.Column("person_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("last_login_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("person_id"),
    )
    op.create_index("uq_account_email_lower", "account", [sa.text("lower(email)")], unique=True)

    op.create_table(
        "login_token",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index("ix_login_token_email", "login_token", ["email"])

    # consent: person_id nullable + ON DELETE SET NULL
    op.drop_constraint("consent_person_id_fkey", "consent", type_="foreignkey")
    op.alter_column("consent", "person_id", existing_type=sa.Integer(), nullable=True)
    op.create_foreign_key(
        "consent_person_id_fkey", "consent", "person", ["person_id"], ["id"],
        ondelete="SET NULL",
    )
    op.add_column("consent", sa.Column("account_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "consent_account_id_fkey", "consent", "account", ["account_id"], ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_consent_account_id", "consent", ["account_id"])
    op.add_column(
        "consent",
        sa.Column("policy_version", sa.String(length=32),
                  server_default="2026-11-v1", nullable=False),
    )
    # VARCHAR stays VARCHAR; narrow to 32 and add the CHECK (no prod rows exist).
    op.alter_column("consent", "purpose", existing_type=sa.String(length=100),
                    type_=sa.String(length=32), existing_nullable=False)
    op.create_check_constraint(
        "consent_purpose",
        "consent",
        "purpose IN ('profile_storage', 'public_campus_listing')",
    )


def downgrade() -> None:
    op.drop_constraint("consent_purpose", "consent", type_="check")
    op.alter_column("consent", "purpose", existing_type=sa.String(length=32),
                    type_=sa.String(length=100), existing_nullable=False)
    op.drop_column("consent", "policy_version")
    op.drop_index("ix_consent_account_id", table_name="consent")
    op.drop_constraint("consent_account_id_fkey", "consent", type_="foreignkey")
    op.drop_column("consent", "account_id")
    op.drop_constraint("consent_person_id_fkey", "consent", type_="foreignkey")
    op.execute("DELETE FROM consent WHERE person_id IS NULL")
    op.alter_column("consent", "person_id", existing_type=sa.Integer(), nullable=False)
    op.create_foreign_key("consent_person_id_fkey", "consent", "person", ["person_id"], ["id"])
    op.drop_index("ix_login_token_email", table_name="login_token")
    op.drop_table("login_token")
    op.drop_index("uq_account_email_lower", table_name="account")
    op.drop_table("account")
