import enum
from datetime import date, datetime
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    Enum,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Visibility(enum.StrEnum):
    public_campus = "public_campus"
    aggregate_only = "aggregate_only"


class EntityKind(enum.StrEnum):
    course = "course"
    skill = "skill"
    company = "company"
    role = "role"
    project_domain = "project_domain"
    honor_type = "honor_type"
    certification = "certification"
    program = "program"


class EventKind(enum.StrEnum):
    course = "course"
    project = "project"
    internship = "internship"
    job = "job"
    honor = "honor"
    certification = "certification"
    higher_study = "higher_study"
    other_outcome = "other_outcome"


class Verification(enum.StrEnum):
    self_reported = "self_reported"
    peer_vouched = "peer_vouched"
    staff_verified = "staff_verified"
    document_verified = "document_verified"


class Channel(enum.StrEnum):
    on_campus = "on_campus"
    off_campus = "off_campus"
    ppo = "ppo"
    referral = "referral"


class CompanySegment(enum.StrEnum):
    service = "service"
    product = "product"
    gcc = "gcc"
    startup = "startup"
    core = "core"
    govt_psu = "govt_psu"
    academia = "academia"


class AccountRole(enum.StrEnum):
    member = "member"
    staff = "staff"


class ConsentPurpose(enum.StrEnum):
    profile_storage = "profile_storage"
    public_campus_listing = "public_campus_listing"


OUTCOME_KINDS: frozenset[EventKind] = frozenset(
    {EventKind.job, EventKind.higher_study, EventKind.other_outcome}
)


def _enum(cls: type[enum.StrEnum], name: str) -> Enum:
    """VARCHAR + CHECK constraint holding the enum *values*."""
    return Enum(
        cls,
        name=name,
        native_enum=False,
        create_constraint=True,
        length=32,
        values_callable=lambda e: [m.value for m in e],
    )


class Base(DeclarativeBase):
    pass


class Branch(Base):
    __tablename__ = "branch"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    name: Mapped[str] = mapped_column(String(200))


class Person(Base):
    __tablename__ = "person"
    __table_args__ = (Index("ix_person_branch_id", "branch_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    display_name: Mapped[str] = mapped_column(String(200))
    batch_year: Mapped[int] = mapped_column(Integer)  # graduation year
    visibility: Mapped[Visibility] = mapped_column(_enum(Visibility, "visibility"))
    claimed: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Entity(Base):
    __tablename__ = "entity"
    __table_args__ = (
        UniqueConstraint("kind", "key", name="uq_entity_kind_key"),
        CheckConstraint(
            "segment IS NULL OR kind = 'company'", name="ck_entity_segment_company_only"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[EntityKind] = mapped_column(_enum(EntityKind, "entity_kind"))
    key: Mapped[str] = mapped_column(String(200))
    name: Mapped[str] = mapped_column(String(200))
    segment: Mapped[CompanySegment | None] = mapped_column(
        _enum(CompanySegment, "company_segment"), nullable=True
    )


class EntityAlias(Base):
    __tablename__ = "entity_alias"
    __table_args__ = (
        UniqueConstraint("kind", "alias_key", name="uq_entity_alias_kind_alias_key"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[EntityKind] = mapped_column(_enum(EntityKind, "alias_entity_kind"))
    alias_key: Mapped[str] = mapped_column(String(200))
    entity_id: Mapped[int] = mapped_column(ForeignKey("entity.id"))


class Event(Base):
    __tablename__ = "event"
    __table_args__ = (
        CheckConstraint(
            "semester IS NULL OR semester BETWEEN 1 AND 8", name="ck_event_semester_range"
        ),
        CheckConstraint(
            "channel IS NULL OR kind = 'job'", name="ck_event_channel_jobs_only"
        ),
        CheckConstraint(
            "entity_id IS NOT NULL OR kind = 'other_outcome'",
            name="ck_event_entity_required",
        ),
        Index("ix_event_person_id", "person_id"),
        Index("ix_event_entity_id", "entity_id"),
        Index("ix_event_org_entity_id", "org_entity_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("person.id"))
    kind: Mapped[EventKind] = mapped_column(_enum(EventKind, "event_kind"))
    entity_id: Mapped[int | None] = mapped_column(ForeignKey("entity.id"), nullable=True)
    org_entity_id: Mapped[int | None] = mapped_column(
        ForeignKey("entity.id"), nullable=True
    )
    title: Mapped[str | None] = mapped_column(String(300), nullable=True)
    semester: Mapped[int | None] = mapped_column(Integer, nullable=True)
    start_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    end_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    verification: Mapped[Verification] = mapped_column(
        _enum(Verification, "verification"),
        default=Verification.self_reported,
        server_default=Verification.self_reported.value,
    )
    channel: Mapped[Channel | None] = mapped_column(
        _enum(Channel, "channel"), nullable=True
    )
    source_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    detail: Mapped[dict[str, Any]] = mapped_column(
        JSONB, default=dict, server_default=text("'{}'::jsonb")
    )


class EventSkill(Base):
    __tablename__ = "event_skill"

    event_id: Mapped[int] = mapped_column(
        ForeignKey("event.id", ondelete="CASCADE"), primary_key=True
    )
    entity_id: Mapped[int] = mapped_column(ForeignKey("entity.id"), primary_key=True)


class Account(Base):
    __tablename__ = "account"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320))
    role: Mapped[AccountRole] = mapped_column(
        _enum(AccountRole, "account_role"),
        default=AccountRole.member,
        server_default=AccountRole.member.value,
    )
    person_id: Mapped[int | None] = mapped_column(
        ForeignKey("person.id", ondelete="SET NULL"), unique=True, nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    last_login_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    adult_attested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


Index("uq_account_email_lower", func.lower(Account.email), unique=True)


class LoginToken(Base):
    __tablename__ = "login_token"

    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Consent(Base):
    __tablename__ = "consent"

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int | None] = mapped_column(
        ForeignKey("person.id", ondelete="SET NULL"), nullable=True
    )
    account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True, index=True
    )
    purpose: Mapped[str] = mapped_column(_enum(ConsentPurpose, "consent_purpose"))
    policy_version: Mapped[str] = mapped_column(
        String(32), server_default="2026-11-v1"
    )
    granted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
