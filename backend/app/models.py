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
    JSON,
    String,
    Text,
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
    proctor_sharing = "proctor_sharing"


class PersonOrigin(enum.StrEnum):
    seed = "seed"
    import_ = "import"
    self_service = "self_service"


class LinkPurpose(enum.StrEnum):
    vouch = "vouch"
    claim = "claim"


class LinkSendMode(enum.StrEnum):
    email = "email"
    shared = "shared"


class ClaimStatus(enum.StrEnum):
    pending = "pending"
    approved = "approved"
    rejected = "rejected"


class OutboxStatus(enum.StrEnum):
    queued = "queued"
    sent = "sent"
    failed = "failed"


class ExplainerStatus(enum.StrEnum):
    pending = "pending"
    published = "published"
    rejected = "rejected"


class LetterStatus(enum.StrEnum):
    pending = "pending"
    published = "published"
    rejected = "rejected"


class StepStatus(enum.StrEnum):
    planned = "planned"
    doing = "doing"
    done = "done"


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
    origin: Mapped[PersonOrigin] = mapped_column(
        _enum(PersonOrigin, "person_origin"),
        server_default=PersonOrigin.self_service.value,
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    verified_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )
    card_slug: Mapped[str | None] = mapped_column(String(16), unique=True, nullable=True)
    card_enabled: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true")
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
    last_seen_at: Mapped[datetime | None] = mapped_column(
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


class Vouch(Base):
    __tablename__ = "vouch"
    __table_args__ = (
        CheckConstraint(
            "voucher_person_id <> vouchee_person_id", name="ck_vouch_not_self"
        ),
        Index(
            "uq_vouch_active_pair",
            "voucher_person_id",
            "vouchee_person_id",
            unique=True,
            postgresql_where=text("withdrawn_at IS NULL"),
        ),
        Index("ix_vouch_vouchee_person_id", "vouchee_person_id"),
        Index("ix_vouch_voucher_person_id", "voucher_person_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    voucher_person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE")
    )
    vouchee_person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    withdrawn_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class SingleUseLink(Base):
    __tablename__ = "single_use_link"
    __table_args__ = (Index("ix_single_use_link_person_purpose", "person_id", "purpose"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    purpose: Mapped[LinkPurpose] = mapped_column(_enum(LinkPurpose, "link_purpose"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("person.id", ondelete="CASCADE"))
    created_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    used_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )
    send_mode: Mapped[LinkSendMode | None] = mapped_column(
        _enum(LinkSendMode, "link_send_mode"), nullable=True
    )
    # wrong USNs given against this (claim) link; the link is voided at the limit
    failed_attempts: Mapped[int] = mapped_column(Integer, default=0, server_default="0")


class RoleExplainer(Base):
    __tablename__ = "role_explainer"
    __table_args__ = (
        Index(
            "uq_role_explainer_live",
            "author_person_id",
            "role_entity_id",
            unique=True,
            postgresql_where=text("status <> 'rejected'"),
        ),
        Index("ix_role_explainer_role_status", "role_entity_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    role_entity_id: Mapped[int] = mapped_column(ForeignKey("entity.id"))
    author_person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE")
    )
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[ExplainerStatus] = mapped_column(
        _enum(ExplainerStatus, "explainer_status"),
        default=ExplainerStatus.pending,
        server_default=ExplainerStatus.pending.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )


class PersonContact(Base):
    __tablename__ = "person_contact"
    __table_args__ = (UniqueConstraint("branch_id", "usn", name="uq_person_contact_branch_usn"),)

    person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE"), primary_key=True
    )
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    usn: Mapped[str] = mapped_column(String(20))
    email: Mapped[str | None] = mapped_column(String(320), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ErasedUsn(Base):
    __tablename__ = "erased_usn"

    id: Mapped[int] = mapped_column(primary_key=True)
    usn_hmac: Mapped[str] = mapped_column(String(64), unique=True)
    erased_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ImportBatch(Base):
    __tablename__ = "import_batch"

    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )
    filename: Mapped[str] = mapped_column(String(255))
    counts: Mapped[dict[str, Any]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ClaimRequest(Base):
    __tablename__ = "claim_request"
    __table_args__ = (
        Index(
            "uq_claim_request_pending_person",
            "person_id",
            unique=True,
            postgresql_where=text("status = 'pending'"),
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("person.id", ondelete="CASCADE"))
    account_id: Mapped[int] = mapped_column(ForeignKey("account.id", ondelete="CASCADE"))
    link_id: Mapped[int | None] = mapped_column(
        ForeignKey("single_use_link.id", ondelete="SET NULL"), nullable=True
    )
    send_mode: Mapped[LinkSendMode] = mapped_column(
        _enum(LinkSendMode, "claim_send_mode")
    )
    usn_matched: Mapped[bool] = mapped_column(Boolean)
    email_matched: Mapped[bool] = mapped_column(Boolean)
    status: Mapped[ClaimStatus] = mapped_column(
        _enum(ClaimStatus, "claim_status"),
        default=ClaimStatus.pending,
        server_default=ClaimStatus.pending.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )


class InviteOutbox(Base):
    __tablename__ = "invite_outbox"

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("person.id", ondelete="CASCADE"))
    to_email: Mapped[str] = mapped_column(String(320))
    link_url: Mapped[str] = mapped_column(Text)
    status: Mapped[OutboxStatus] = mapped_column(
        _enum(OutboxStatus, "outbox_status"),
        default=OutboxStatus.queued,
        server_default=OutboxStatus.queued.value,
    )
    attempts: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))
    last_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    sent_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class DailyViewCount(Base):
    __tablename__ = "daily_view_count"

    day: Mapped[date] = mapped_column(Date, primary_key=True)
    route: Mapped[str] = mapped_column(String(40), primary_key=True)
    count: Mapped[int] = mapped_column(Integer, default=0, server_default=text("0"))


class StudentTarget(Base):
    __tablename__ = "student_target"

    person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE"), primary_key=True
    )
    role_entity_id: Mapped[int] = mapped_column(ForeignKey("entity.id"))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class RoadmapStep(Base):
    __tablename__ = "roadmap_step"
    __table_args__ = (Index("ix_roadmap_step_person_id", "person_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    person_id: Mapped[int] = mapped_column(ForeignKey("person.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(120))
    entity_id: Mapped[int | None] = mapped_column(
        ForeignKey("entity.id", ondelete="SET NULL"), nullable=True
    )
    kind: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[StepStatus] = mapped_column(
        _enum(StepStatus, "step_status"),
        default=StepStatus.planned,
        server_default=StepStatus.planned.value,
    )
    note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    position: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
    done_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class StudentUsn(Base):
    __tablename__ = "student_usn"
    __table_args__ = (UniqueConstraint("branch_id", "usn", name="uq_student_usn_branch_usn"),)

    person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE"), primary_key=True
    )
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    usn: Mapped[str] = mapped_column(String(20))


class Proctor(Base):
    __tablename__ = "proctor"
    __table_args__ = (UniqueConstraint("branch_id", "email", name="uq_proctor_branch_email"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    email: Mapped[str] = mapped_column(String(320))
    name: Mapped[str] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ProctorMentee(Base):
    __tablename__ = "proctor_mentee"
    __table_args__ = (
        UniqueConstraint("branch_id", "usn", name="uq_proctor_mentee_branch_usn"),
        Index("ix_proctor_mentee_proctor_id", "proctor_id"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    proctor_id: Mapped[int] = mapped_column(ForeignKey("proctor.id", ondelete="CASCADE"))
    branch_id: Mapped[int] = mapped_column(ForeignKey("branch.id"))
    usn: Mapped[str] = mapped_column(String(20))
    mentee_name: Mapped[str] = mapped_column(String(200))
    mentee_batch_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    last_discussed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class ProctorBlock(Base):
    __tablename__ = "proctor_block"

    proctor_id: Mapped[int] = mapped_column(
        ForeignKey("proctor.id", ondelete="CASCADE"), primary_key=True
    )
    person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE"), primary_key=True
    )


class TimeCapsuleLetter(Base):
    __tablename__ = "time_capsule_letter"
    __table_args__ = (
        CheckConstraint(
            "open_semester BETWEEN 1 AND 8", name="ck_time_capsule_letter_semester"
        ),
        Index("ix_time_capsule_letter_role_status", "role_entity_id", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    author_person_id: Mapped[int] = mapped_column(
        ForeignKey("person.id", ondelete="CASCADE")
    )
    role_entity_id: Mapped[int] = mapped_column(ForeignKey("entity.id"))
    open_semester: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[LetterStatus] = mapped_column(
        _enum(LetterStatus, "letter_status"),
        default=LetterStatus.pending,
        server_default=LetterStatus.pending.value,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    decided_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    decided_by_account_id: Mapped[int | None] = mapped_column(
        ForeignKey("account.id", ondelete="SET NULL"), nullable=True
    )
