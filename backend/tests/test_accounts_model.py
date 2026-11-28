import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.models import Account, AccountRole, Branch, Consent, Person, Visibility


def _person(session: Session, name: str = "P") -> Person:
    branch = session.scalar(select(Branch).where(Branch.code == "CS"))
    if branch is None:
        branch = Branch(code="CS", name="Computer Science")
        session.add(branch)
        session.flush()
    p = Person(
        branch_id=branch.id, display_name=name, batch_year=2024,
        visibility=Visibility.public_campus,
    )
    session.add(p)
    session.flush()
    return p


def test_account_email_unique_case_insensitive(session: Session) -> None:
    session.add(Account(email="A@x.com"))
    session.flush()
    session.add(Account(email="a@x.com"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_account_defaults(session: Session) -> None:
    a = Account(email="d@x.com")
    session.add(a)
    session.flush()
    session.refresh(a)
    assert a.role == AccountRole.member
    assert a.created_at is not None
    assert a.last_login_at is None


def test_one_account_per_person(session: Session) -> None:
    p = _person(session)
    session.add(Account(email="one@x.com", person_id=p.id))
    session.flush()
    session.add(Account(email="two@x.com", person_id=p.id))
    with pytest.raises(IntegrityError):
        session.flush()


def test_consent_purpose_checked(session: Session) -> None:
    p = _person(session)
    session.add(Consent(person_id=p.id, purpose="marketing"))
    with pytest.raises(IntegrityError):
        session.flush()


def test_consent_policy_version_default(session: Session) -> None:
    p = _person(session)
    c = Consent(person_id=p.id, purpose="profile_storage")
    session.add(c)
    session.flush()
    session.refresh(c)
    assert c.policy_version == "2026-11-v1"


def test_person_delete_keeps_consent(session: Session) -> None:
    p = _person(session)
    c = Consent(person_id=p.id, purpose="profile_storage")
    session.add(c)
    session.flush()
    cid = c.id
    session.execute(text("DELETE FROM person WHERE id = :i"), {"i": p.id})
    session.expire_all()
    kept = session.get(Consent, cid)
    assert kept is not None and kept.person_id is None


def test_account_delete_keeps_consent(session: Session) -> None:
    a = Account(email="del@x.com")
    session.add(a)
    session.flush()
    c = Consent(account_id=a.id, purpose="public_campus_listing")
    session.add(c)
    session.flush()
    cid = c.id
    session.execute(text("DELETE FROM account WHERE id = :i"), {"i": a.id})
    session.expire_all()
    kept = session.get(Consent, cid)
    assert kept is not None and kept.account_id is None


def test_new_settings_defaults() -> None:
    s = Settings(_env_file=None)
    assert s.secret_key == "dev-insecure-change-me"
    assert s.public_base_url == "http://localhost:3000"
    assert s.allowed_origins == ["http://localhost:3000"]
    assert s.cookie_secure is False
    assert s.email_backend == "console"
    assert s.email_outbox_dir.name == ".outbox"
    assert s.email_outbox_dir.parent.name == "backend"
    assert s.admin_emails == []
    assert s.policy_version == "2026-11-v1"
