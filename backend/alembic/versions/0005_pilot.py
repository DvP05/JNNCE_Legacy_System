"""pilot data model: person_contact, erased_usn, import_batch, claim_request,
invite_outbox, daily_view_count, link send_mode, account.last_seen_at

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-09 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005"
down_revision: Union[str, Sequence[str], None] = "0004"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _enum(name: str, *values: str) -> sa.Enum:
    return sa.Enum(*values, name=name, native_enum=False,
                   create_constraint=True, length=32)


def _now() -> sa.TextClause:
    return sa.text("now()")


def upgrade() -> None:
    op.add_column(
        "account", sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "single_use_link",
        sa.Column("send_mode", _enum("link_send_mode", "email", "shared"), nullable=True),
    )

    op.create_table(
        "person_contact",
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("branch_id", sa.Integer(), nullable=False),
        sa.Column("usn", sa.String(length=20), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["branch_id"], ["branch.id"]),
        sa.PrimaryKeyConstraint("person_id"),
        sa.UniqueConstraint("branch_id", "usn", name="uq_person_contact_branch_usn"),
    )

    op.create_table(
        "erased_usn",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("usn_hmac", sa.String(length=64), nullable=False),
        sa.Column("erased_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("usn_hmac"),
    )

    op.create_table(
        "import_batch",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("branch_id", sa.Integer(), nullable=False),
        sa.Column("account_id", sa.Integer(), nullable=True),
        sa.Column("filename", sa.String(length=255), nullable=False),
        sa.Column("counts", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branch.id"]),
        sa.ForeignKeyConstraint(["account_id"], ["account.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "claim_request",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("account_id", sa.Integer(), nullable=False),
        sa.Column("link_id", sa.Integer(), nullable=True),
        sa.Column("send_mode", _enum("claim_send_mode", "email", "shared"),
                  nullable=False),
        sa.Column("usn_matched", sa.Boolean(), nullable=False),
        sa.Column("email_matched", sa.Boolean(), nullable=False),
        sa.Column("status", _enum("claim_status", "pending", "approved", "rejected"),
                  server_default="pending", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_account_id", sa.Integer(), nullable=True),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["account_id"], ["account.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["link_id"], ["single_use_link.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["decided_by_account_id"], ["account.id"],
                                ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "uq_claim_request_pending_person", "claim_request", ["person_id"],
        unique=True, postgresql_where=sa.text("status = 'pending'"),
    )

    op.create_table(
        "invite_outbox",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("to_email", sa.String(length=320), nullable=False),
        sa.Column("link_url", sa.Text(), nullable=False),
        sa.Column("status", _enum("outbox_status", "queued", "sent", "failed"),
                  server_default="queued", nullable=False),
        sa.Column("attempts", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "daily_view_count",
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("route", sa.String(length=40), nullable=False),
        sa.Column("count", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.PrimaryKeyConstraint("day", "route"),
    )


def downgrade() -> None:
    op.drop_table("daily_view_count")
    op.drop_table("invite_outbox")
    op.drop_index("uq_claim_request_pending_person", table_name="claim_request")
    op.drop_table("claim_request")
    op.drop_table("import_batch")
    op.drop_table("erased_usn")
    op.drop_table("person_contact")
    op.drop_constraint("link_send_mode", "single_use_link", type_="check")
    op.drop_column("single_use_link", "send_mode")
    op.drop_column("account", "last_seen_at")
