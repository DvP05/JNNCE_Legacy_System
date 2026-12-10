"""proctor loop: student_target, roadmap_step, student_usn, proctor, proctor_mentee,
proctor_block, consent purpose proctor_sharing

Revision ID: 0008
Revises: 0007
Create Date: 2026-12-10 10:00:00
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008"
down_revision: Union[str, Sequence[str], None] = "0007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _now() -> sa.TextClause:
    return sa.text("now()")


def upgrade() -> None:
    op.drop_constraint("consent_purpose", "consent", type_="check")
    op.create_check_constraint(
        "consent_purpose",
        "consent",
        "purpose IN ('profile_storage', 'public_campus_listing', 'proctor_sharing')",
    )

    op.create_table(
        "student_target",
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("role_entity_id", sa.Integer(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["role_entity_id"], ["entity.id"]),
        sa.PrimaryKeyConstraint("person_id"),
    )

    op.create_table(
        "roadmap_step",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(length=120), nullable=False),
        sa.Column("entity_id", sa.Integer(), nullable=True),
        sa.Column("kind", sa.String(length=20), nullable=True),
        sa.Column(
            "status",
            sa.Enum("planned", "doing", "done", name="step_status", native_enum=False,
                    create_constraint=True, length=32),
            server_default="planned", nullable=False,
        ),
        sa.Column("note", sa.String(length=500), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.Column("done_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["entity_id"], ["entity.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_roadmap_step_person_id", "roadmap_step", ["person_id"])

    op.create_table(
        "student_usn",
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.Column("branch_id", sa.Integer(), nullable=False),
        sa.Column("usn", sa.String(length=20), nullable=False),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["branch_id"], ["branch.id"]),
        sa.PrimaryKeyConstraint("person_id"),
        sa.UniqueConstraint("branch_id", "usn", name="uq_student_usn_branch_usn"),
    )

    op.create_table(
        "proctor",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("branch_id", sa.Integer(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=_now(), nullable=False),
        sa.ForeignKeyConstraint(["branch_id"], ["branch.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("branch_id", "email", name="uq_proctor_branch_email"),
    )

    op.create_table(
        "proctor_mentee",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("proctor_id", sa.Integer(), nullable=False),
        sa.Column("branch_id", sa.Integer(), nullable=False),
        sa.Column("usn", sa.String(length=20), nullable=False),
        sa.Column("mentee_name", sa.String(length=200), nullable=False),
        sa.Column("mentee_batch_year", sa.Integer(), nullable=True),
        sa.Column("last_discussed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["proctor_id"], ["proctor.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["branch_id"], ["branch.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("branch_id", "usn", name="uq_proctor_mentee_branch_usn"),
    )
    op.create_index("ix_proctor_mentee_proctor_id", "proctor_mentee", ["proctor_id"])

    op.create_table(
        "proctor_block",
        sa.Column("proctor_id", sa.Integer(), nullable=False),
        sa.Column("person_id", sa.Integer(), nullable=False),
        sa.ForeignKeyConstraint(["proctor_id"], ["proctor.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["person_id"], ["person.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("proctor_id", "person_id"),
    )


def downgrade() -> None:
    op.drop_table("proctor_block")
    op.drop_index("ix_proctor_mentee_proctor_id", table_name="proctor_mentee")
    op.drop_table("proctor_mentee")
    op.drop_table("proctor")
    op.drop_table("student_usn")
    op.drop_index("ix_roadmap_step_person_id", table_name="roadmap_step")
    op.drop_table("roadmap_step")
    op.drop_table("student_target")
    op.execute("DELETE FROM consent WHERE purpose = 'proctor_sharing'")
    op.drop_constraint("consent_purpose", "consent", type_="check")
    op.create_check_constraint(
        "consent_purpose",
        "consent",
        "purpose IN ('profile_storage', 'public_campus_listing')",
    )
