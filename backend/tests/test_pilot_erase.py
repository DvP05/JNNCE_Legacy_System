import pytest
from sqlalchemy import text

from app.config import settings
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    ErasedUsn,
    Event,
    InviteOutbox,
    LinkPurpose,
    LinkSendMode,
    Person,
    PersonContact,
    SingleUseLink,
)
from app.pilot.usn import usn_hmac
from tests.test_import import GOOD, GOOD_EVENTS, commit, files, staff_client  # noqa: F401


def _imported(staff_client, session, name="Asha Rao"):
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    return session.query(Person).filter_by(display_name=name).one()


def _erase(c, person_id, confirm):
    return c.post(f"/api/staff/people/{person_id}/erase", json={"confirm": confirm})


def _extras(session, person, account=None, status=ClaimStatus.approved):
    from datetime import UTC, datetime, timedelta

    link = SingleUseLink(
        purpose=LinkPurpose.claim,
        token_hash="h" * 64,
        person_id=person.id,
        expires_at=datetime.now(UTC) + timedelta(days=1),
    )
    session.add(link)
    session.add(InviteOutbox(person_id=person.id, to_email="a@example.com", link_url="x"))
    session.flush()
    if account is not None:
        session.add(
            ClaimRequest(
                person_id=person.id,
                account_id=account.id,
                link_id=link.id,
                send_mode=LinkSendMode.shared,
                usn_matched=True,
                email_matched=False,
                status=status,
            )
        )
    session.commit()


def test_staff_erase_removes_person_and_contact_and_suppresses(staff_client, session):
    asha = _imported(staff_client, session)
    pid = asha.id
    _extras(session, asha)
    r = _erase(staff_client, pid, "  Asha Rao ")
    assert r.status_code == 204
    session.expire_all()
    assert session.get(Person, pid) is None
    assert session.query(PersonContact).filter_by(usn="4JN19CS001").count() == 0
    assert session.query(Event).filter_by(person_id=pid).count() == 0
    assert session.query(InviteOutbox).filter_by(person_id=pid).count() == 0
    assert session.query(SingleUseLink).filter_by(person_id=pid).count() == 0
    assert session.query(ErasedUsn).filter_by(usn_hmac=usn_hmac("4jn19cs001")).count() == 1
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["skipped_erased"] == 1


def test_staff_erase_requires_exact_name(staff_client, session):
    asha = _imported(staff_client, session)
    r = _erase(staff_client, asha.id, "asha rao")
    assert r.status_code == 422
    assert r.json()["detail"] == "Type the person's name exactly to confirm."
    session.expire_all()
    assert session.get(Person, asha.id) is not None
    assert session.query(ErasedUsn).count() == 0


def test_staff_erase_refuses_when_account_attached(staff_client, session):
    from tests.conftest import attach_account

    asha = _imported(staff_client, session)
    attach_account(session, asha, "asha@example.com")
    r = _erase(staff_client, asha.id, "Asha Rao")
    assert r.status_code == 409
    assert r.json()["detail"] == "This person has an account; they can erase it from their profile."
    session.expire_all()
    assert session.get(Person, asha.id) is not None


def test_staff_erase_unknown_person_is_404(staff_client):
    assert _erase(staff_client, 999999, "x").status_code == 404


def test_staff_erase_is_staff_only(staff_client, make_member_client, session):
    asha = _imported(staff_client, session)
    m = make_member_client("someone@example.com")
    assert _erase(m, asha.id, "Asha Rao").status_code == 403


def test_self_erase_of_claimed_import_suppresses_usn(staff_client, session):
    from tests.conftest import attach_account

    asha = _imported(staff_client, session)
    c = attach_account(session, asha, "asha@example.com")
    _extras(session, asha, session.query(Account).filter_by(email="asha@example.com").one())
    r = c.request("DELETE", "/api/me", json={"confirm": "asha@example.com"})
    assert r.status_code == 204
    session.expire_all()
    assert session.query(Person).filter_by(display_name="Asha Rao").count() == 0
    assert session.query(ErasedUsn).count() == 1
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["skipped_erased"] == 1 and out["new"] == 0


def test_pending_claimant_self_erase_keeps_person_unsuppressed(staff_client, session):
    from tests.conftest import attach_account

    asha = _imported(staff_client, session)
    pid = asha.id
    c = attach_account(session, asha, "asha@example.com")
    acct = session.query(Account).filter_by(email="asha@example.com").one()
    _extras(session, asha, acct, status=ClaimStatus.pending)
    r = c.request("DELETE", "/api/me", json={"confirm": "asha@example.com"})
    assert r.status_code == 204
    session.expire_all()
    assert session.query(Account).filter_by(email="asha@example.com").count() == 0
    person = session.get(Person, pid)
    assert person is not None and person.claimed is False
    assert session.query(PersonContact).filter_by(person_id=pid).count() == 1
    assert session.query(ErasedUsn).count() == 0
    assert session.query(ClaimRequest).filter_by(person_id=pid).count() == 0
    out = commit(staff_client, files(GOOD, GOOD_EVENTS))
    assert out["skipped_erased"] == 0


def test_self_erase_without_contact_adds_no_suppression(member_client, session):
    body = {
        "display_name": "Plain Person",
        "branch_code": "CSE",
        "batch_year": 2023,
        "visibility": "aggregate_only",
        "consent_public_listing": False,
        "consent_profile_storage": True,
        "confirm_adult": True,
    }
    from tests.test_pathway_service import make_branch

    make_branch(session, "CSE")
    session.commit()
    assert member_client.post("/api/me/profile", json=body).status_code == 201
    r = member_client.request("DELETE", "/api/me", json={"confirm": "member@example.com"})
    assert r.status_code == 204
    assert session.query(ErasedUsn).count() == 0


def test_erased_usn_table_holds_no_plaintext(staff_client, session):
    asha = _imported(staff_client, session)
    _erase(staff_client, asha.id, "Asha Rao")
    rows = session.execute(text("SELECT usn_hmac FROM erased_usn")).scalars().all()
    assert len(rows) == 1
    assert "4JN19CS001" not in rows[0].upper() and len(rows[0]) == 64
    assert rows[0] == usn_hmac("4JN19CS001")


def test_suppress_ignores_duplicate(staff_client, session):
    from app.pilot.erase import suppress_person

    asha = _imported(staff_client, session)
    suppress_person(session, asha.id)
    suppress_person(session, asha.id)
    session.commit()
    assert session.query(ErasedUsn).count() == 1


def test_staff_erase_is_committed_not_just_flushed(staff_client, session):
    """Check from a second connection: the route must commit (get_session never does)."""
    from sqlalchemy.orm import Session as S

    from tests.conftest import test_engine

    asha = _imported(staff_client, session)
    pid = asha.id
    assert _erase(staff_client, pid, "Asha Rao").status_code == 204
    with S(test_engine) as other:
        assert other.get(Person, pid) is None
        assert other.query(PersonContact).filter_by(person_id=pid).count() == 0
        assert other.query(ErasedUsn).count() == 1


def test_failed_staff_erase_leaves_nothing_behind(staff_client, session):
    from sqlalchemy.orm import Session as S

    from tests.conftest import test_engine

    asha = _imported(staff_client, session)
    assert _erase(staff_client, asha.id, "wrong").status_code == 422
    with S(test_engine) as other:
        assert other.get(Person, asha.id) is not None
        assert other.query(ErasedUsn).count() == 0


def test_staff_erase_failure_after_flush_rolls_everything_back(
    staff_client, session, monkeypatch
):
    from sqlalchemy.orm import Session as S

    from app.pilot import erase
    from tests.conftest import test_engine

    asha = _imported(staff_client, session)
    pid = asha.id
    real_delete = erase.delete

    def boom(entity, *a, **k):
        if entity is Person:
            raise RuntimeError("boom")
        return real_delete(entity, *a, **k)

    monkeypatch.setattr(erase, "delete", boom)
    with pytest.raises(RuntimeError):
        _erase(staff_client, pid, "Asha Rao")
    with S(test_engine) as other:
        assert other.get(Person, pid) is not None
        assert other.query(PersonContact).filter_by(person_id=pid).count() == 1
        assert other.query(Event).filter_by(person_id=pid).count() > 0
        assert other.query(ErasedUsn).count() == 0
