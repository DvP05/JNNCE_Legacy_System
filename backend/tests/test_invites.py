import csv
import io
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.claims.service import CLAIM_TTL
from app.config import settings
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    InviteOutbox,
    LinkSendMode,
    OutboxStatus,
    Person,
    PersonContact,
)
from app.pilot import invites
from tests.conftest import Recorder, test_engine
from tests.test_claim_identity import _confirm, _durable, _import
from tests.test_import import GOOD, GOOD_EVENTS, commit, files, staff_client  # noqa: F401

NOW = datetime(2026, 12, 9, 10, 0, tzinfo=timezone.utc)


def _ids(session) -> dict[str, int]:
    return {p.display_name: p.id for p in session.query(Person).all()}


def _boss(session) -> Account:
    return session.query(Account).filter_by(email="boss@example.com").one()


def _many(session, n: int, start: int = 0) -> list[int]:
    """n unclaimed imported people with emails, built directly."""
    from app.models import Branch, PersonOrigin, Visibility

    branch = session.query(Branch).filter_by(code="CSE").one()
    out = []
    for i in range(start, start + n):
        p = Person(
            display_name=f"P{i}", batch_year=2023, branch_id=branch.id,
            origin=PersonOrigin.import_, visibility=Visibility.aggregate_only, claimed=False,
        )
        session.add(p)
        session.flush()
        session.add(PersonContact(person_id=p.id, branch_id=branch.id, usn=f"4JN19CD{i:03d}", email=f"p{i}@example.com"))
        out.append(p.id)
    session.commit()
    return out


def test_queue_skips_no_email_and_claimed(staff_client, session, make_member_client):
    _import(staff_client, session)
    ids = _ids(session)
    # claim Asha through an email-mode link
    from tests.test_claim_identity import _email_link

    tok = _email_link(session, ids["Asha Rao"])
    user = make_member_client("asha@example.com")
    assert _confirm(user, tok).status_code == 201
    r = staff_client.post(
        "/api/staff/invites/send",
        json={"person_ids": [ids["Asha Rao"], ids["Ravi K"], ids["Mita S"], 99999]},
    )
    assert r.status_code == 200, r.text
    assert r.json() == {"queued": 1, "skipped_no_email": 1, "skipped_claimed": 2}
    _durable(session)
    rows = session.query(InviteOutbox).all()
    assert len(rows) == 1 and rows[0].to_email == "ravi@example.com"
    assert rows[0].status == OutboxStatus.queued


def test_send_route_is_durable(staff_client, session):
    _import(staff_client, session)
    pid = _ids(session)["Ravi K"]
    staff_client.post("/api/staff/invites/send", json={"person_ids": [pid]})
    _durable(session)
    with Session(test_engine) as s:
        assert s.query(InviteOutbox).count() == 1


def test_resend_supersedes_old_link_and_queued_row(staff_client, session):
    _import(staff_client, session)
    pid = _ids(session)["Ravi K"]
    for _ in range(2):
        staff_client.post("/api/staff/invites/send", json={"person_ids": [pid]})
    session.expire_all()
    rows = session.query(InviteOutbox).order_by(InviteOutbox.id).all()
    assert [r.status for r in rows] == [OutboxStatus.failed, OutboxStatus.queued]
    assert rows[0].last_error == "superseded by a newer invite"
    assert rows[0].link_url == ""
    queued_link = rows[1].link_url
    assert queued_link
    rec = Recorder()
    assert invites.drain_outbox(session, rec, NOW) == 1
    assert len(rec.sent) == 1
    assert rec.sent[0][2].count(queued_link) == 1
    session.expire_all()
    assert session.query(InviteOutbox).order_by(InviteOutbox.id).all()[1].link_url == ""


def test_drain_respects_rate_and_daily_cap(session, staff_client, monkeypatch):
    ids = _many(session, 25)
    boss = _boss(session)
    invites.queue_invites(session, boss, ids)
    session.commit()
    monkeypatch.setattr(settings, "invite_rate_per_minute", 20)
    monkeypatch.setattr(settings, "invite_daily_cap", 300)
    rec = Recorder()
    assert invites.drain_outbox(session, rec, NOW) == 20
    # same minute: the rate window is used up
    assert invites.drain_outbox(session, rec, NOW + timedelta(seconds=30)) == 0
    assert invites.drain_outbox(session, rec, NOW + timedelta(seconds=61)) == 5
    assert len(rec.sent) == 25
    # daily cap
    monkeypatch.setattr(settings, "invite_daily_cap", 27)
    more = _many(session, 5, start=25)
    invites.queue_invites(session, boss, more)
    session.commit()
    assert invites.drain_outbox(session, rec, NOW + timedelta(minutes=5)) == 2
    assert invites.drain_outbox(session, rec, NOW + timedelta(minutes=10)) == 0
    # the next day it resumes
    assert invites.drain_outbox(session, rec, NOW + timedelta(days=1)) == 3


def test_drain_is_oldest_first(session, staff_client, monkeypatch):
    ids = _many(session, 3)
    invites.queue_invites(session, _boss(session), ids)
    session.commit()
    monkeypatch.setattr(settings, "invite_rate_per_minute", 1)
    rec = Recorder()
    invites.drain_outbox(session, rec, NOW)
    assert rec.sent[0][0] == "p0@example.com"


def test_concurrent_drains_do_not_double_send(session, staff_client):
    ids = _many(session, 3)
    invites.queue_invites(session, _boss(session), ids)
    session.commit()

    with Session(test_engine) as holder:
        assert holder.execute(text("SELECT pg_try_advisory_xact_lock(424242)")).scalar() is True
        with Session(test_engine) as other:
            rec = Recorder()
            assert invites.drain_outbox(other, rec, NOW) == 0
            assert rec.sent == []
        holder.rollback()

    # a drain started while another is mid-send sends nothing itself
    inner_results: list[int] = []

    class Reentrant(Recorder):
        def send(self, to, subject, body):
            super().send(to, subject, body)
            with Session(test_engine) as other:
                inner_results.append(invites.drain_outbox(other, Recorder(), NOW))

    rec = Reentrant()
    with Session(test_engine) as first:
        assert invites.drain_outbox(first, rec, NOW) == 3
    assert inner_results == [0, 0, 0]
    assert len(rec.sent) == 3 and len({s[0] for s in rec.sent}) == 3


def test_drain_commits_and_releases_lock(session, staff_client):
    invites.queue_invites(session, _boss(session), _many(session, 1))
    session.commit()
    with Session(test_engine) as s:
        assert invites.drain_outbox(s, Recorder(), NOW) == 1
    with Session(test_engine) as s:
        assert s.query(InviteOutbox).one().status == OutboxStatus.sent
        assert s.execute(text("SELECT pg_try_advisory_xact_lock(424242)")).scalar() is True


def test_send_failure_marked_failed_not_dropped(session, staff_client):
    ids = _many(session, 2)
    invites.queue_invites(session, _boss(session), ids)
    session.commit()

    class Flaky(Recorder):
        def send(self, to, subject, body):
            if to == "p0@example.com":
                raise RuntimeError("550 p0@example.com rejected " + "x" * 600)
            super().send(to, subject, body)

    rec = Flaky()
    assert invites.drain_outbox(session, rec, NOW) == 1
    session.expire_all()
    bad, good = session.query(InviteOutbox).order_by(InviteOutbox.id).all()
    assert bad.status == OutboxStatus.failed and bad.attempts == 1
    assert bad.last_error == "send failed: RuntimeError" and "@" not in bad.last_error
    assert bad.sent_at is None and bad.link_url == ""
    assert session.query(InviteOutbox).filter_by(status=OutboxStatus.failed).count() == 1
    assert good.status == OutboxStatus.sent and good.sent_at == NOW


def test_states_derived_in_priority_order(staff_client, session, make_member_client):
    _import(staff_client, session)
    ids = _ids(session)
    boss = _boss(session)
    ravi = ids["Ravi K"]
    rows = lambda: {r.display_name: r.state for r in invites.list_invites(session, "CSE", None, None)}  # noqa: E731
    assert rows()["Ravi K"] == "not_invited"
    invites.queue_invites(session, boss, [ravi])
    session.commit()
    assert rows()["Ravi K"] == "queued"
    invites.drain_outbox(session, Recorder(), NOW)
    assert rows()["Ravi K"] == "invited"
    ob = session.query(InviteOutbox).one()
    ob.status = OutboxStatus.failed
    session.commit()
    assert rows()["Ravi K"] == "failed"
    # pending beats outbox state
    p = session.get(Person, ravi)
    acct = Account(email="who@example.com")
    session.add(acct)
    session.flush()
    session.add(ClaimRequest(person_id=ravi, account_id=acct.id, status=ClaimStatus.pending,
                             send_mode=LinkSendMode.shared, usn_matched=True, email_matched=False))
    session.commit()
    assert rows()["Ravi K"] == "pending"
    # claimed beats pending
    p.claimed = True
    session.commit()
    assert rows()["Ravi K"] == "claimed"
    by = {r.display_name: r for r in invites.list_invites(session, "CSE", None, "not_invited")}
    assert set(by) == {"Asha Rao", "Mita S"}
    assert by["Mita S"].has_email is False and by["Asha Rao"].has_email is True


def test_list_route_filters_and_hides_contact(staff_client, session):
    _import(staff_client, session)
    r = staff_client.get("/api/staff/invites", params={"batch_year": 2023, "state": "not_invited"})
    assert r.status_code == 200
    assert len(r.json()) == 3
    assert "ravi@example.com" not in r.text and "4JN19CD" not in r.text
    assert staff_client.get("/api/staff/invites", params={"batch_year": 1999}).json() == []
    assert staff_client.get("/api/staff/invites", params={"state": "bogus"}).status_code == 422


def test_invite_email_link_is_email_mode(staff_client, session, make_member_client):
    _import(staff_client, session)
    ravi = _ids(session)["Ravi K"]
    assert staff_client.post("/api/staff/invites/send", json={"person_ids": [ravi]}).status_code == 200
    rec = Recorder()
    assert invites.drain_outbox(session, rec, NOW) == 1
    token = rec.sent[0][2].split("#token=")[1].split()[0]
    user = make_member_client("Ravi@Example.com")
    r = _confirm(user, token)
    assert r.status_code == 201 and r.json()["status"] == "claimed"


def test_invite_email_body_exact(staff_client, session):
    _import(staff_client, session)
    ravi = _ids(session)["Ravi K"]
    staff_client.post("/api/staff/invites/send", json={"person_ids": [ravi]})
    link = session.query(InviteOutbox).one().link_url
    rec = Recorder()
    invites.drain_outbox(session, rec, NOW)
    to, subject, body = rec.sent[0]
    assert to == "ravi@example.com"
    assert subject == "Your JNNCE Legacy record is ready to claim"
    assert body == (
        "Hi Ravi K,\n\n"
        "JNNCE's CSE (Data Science) department has added your record (batch 2023) to JNNCE Legacy, "
        "where juniors see the paths seniors took.\n\n"
        "Claim it to check the details, fix anything wrong and choose whether your name is shown. "
        "Until you do, you only count in anonymous totals.\n\n"
        f"{link}\n\n"
        f"The link works once and expires in {CLAIM_TTL.days} days. "
        "If this isn't you, ignore this email."
    )


def test_queued_invite_not_sent_after_claim_or_erase(staff_client, session, make_member_client):
    _import(staff_client, session)
    ids = _ids(session)
    staff_client.post("/api/staff/invites/send", json={"person_ids": [ids["Ravi K"], ids["Asha Rao"]]})
    # Ravi claims through a shared route (becomes claimed directly)
    session.get(Person, ids["Ravi K"]).claimed = True
    session.commit()
    # Asha is erased
    r = staff_client.post(f"/api/staff/people/{ids['Asha Rao']}/erase", json={"confirm": "Asha Rao"})
    assert r.status_code == 204, r.text
    session.expire_all()
    rec = Recorder()
    assert invites.drain_outbox(session, rec, NOW) == 0
    assert rec.sent == []
    row = session.query(InviteOutbox).filter_by(person_id=ids["Ravi K"]).one()
    assert row.status == OutboxStatus.failed and row.last_error == "no longer claimable"


def test_shared_link_route(staff_client, session):
    _import(staff_client, session)
    ravi = _ids(session)["Ravi K"]
    r = staff_client.post(f"/api/staff/invites/{ravi}/shared-link")
    assert r.status_code == 200
    assert r.json()["url"].startswith(settings.public_base_url + "/claim#token=")
    session.get(Person, ravi).claimed = True
    session.commit()
    assert staff_client.post(f"/api/staff/invites/{ravi}/shared-link").status_code == 422
    assert staff_client.post("/api/staff/invites/99999/shared-link").status_code == 404


def test_export_csv_uses_shared_links_and_excludes_claimed(staff_client, session):
    _import(staff_client, session)
    ids = _ids(session)
    session.get(Person, ids["Asha Rao"]).claimed = True
    session.commit()
    r = staff_client.get("/api/staff/invites/export.csv", params={"batch_year": 2023})
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert r.headers["content-disposition"] == 'attachment; filename="claim-links-2023.csv"'
    rows = list(csv.reader(io.StringIO(r.text)))
    assert rows[0] == ["name", "batch_year", "link"]
    assert sorted(x[0] for x in rows[1:]) == ["Mita S", "Ravi K"]
    assert all("/claim#token=" in x[2] for x in rows[1:])
    assert "ravi@example.com" not in r.text
    session.expire_all()
    from app.models import SingleUseLink

    assert {l.send_mode for l in session.query(SingleUseLink).all()} == {LinkSendMode.shared}
    allr = staff_client.get("/api/staff/invites/export.csv")
    assert 'filename="claim-links-all.csv"' == allr.headers["content-disposition"].split("; ")[1]


def test_export_excludes_pending(staff_client, session):
    _import(staff_client, session)
    ids = _ids(session)
    acct = Account(email="who@example.com")
    session.add(acct)
    session.flush()
    session.add(ClaimRequest(person_id=ids["Ravi K"], account_id=acct.id, status=ClaimStatus.pending,
                             send_mode=LinkSendMode.shared, usn_matched=True, email_matched=False))
    session.commit()
    r = staff_client.get("/api/staff/invites/export.csv")
    assert sorted(x[0] for x in list(csv.reader(io.StringIO(r.text)))[1:]) == ["Asha Rao", "Mita S"]


def test_member_cannot_use_invite_routes(staff_client, member_client):
    assert member_client.get("/api/staff/invites").status_code == 403
    assert member_client.post("/api/staff/invites/send", json={"person_ids": [1]}).status_code == 403
    assert member_client.post("/api/staff/invites/1/shared-link").status_code == 403
    assert member_client.get("/api/staff/invites/export.csv").status_code == 403


def test_worker_started_only_when_enabled(monkeypatch):
    import asyncio

    from fastapi.testclient import TestClient

    from app.main import create_app
    from app.pilot import worker

    calls = []

    def fake(app):
        calls.append(1)

    monkeypatch.setattr(worker, "start_outbox_worker", fake)
    with TestClient(create_app()):
        pass
    assert calls == []
    monkeypatch.setattr(settings, "invite_worker_enabled", True)
    with TestClient(create_app()):
        pass
    assert calls == [1]


def test_worker_loop_drains_and_cancels(session, staff_client, monkeypatch):
    import asyncio

    from fastapi import FastAPI

    from app.pilot import worker

    invites.queue_invites(session, _boss(session), _many(session, 1))
    session.commit()
    rec = Recorder()
    monkeypatch.setattr(worker, "get_email_sender", lambda: rec)
    monkeypatch.setattr(worker, "SessionLocal", lambda: Session(test_engine))
    monkeypatch.setattr(settings, "invite_worker_interval_seconds", 1)

    async def run():
        app = FastAPI()
        worker.start_outbox_worker(app)
        await asyncio.sleep(0.5)
        task = app.state.outbox_task
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task

    asyncio.run(run())
    assert len(rec.sent) == 1


def _live_links(session, pid):
    from app.models import SingleUseLink

    return session.query(SingleUseLink).filter_by(person_id=pid).all()


def test_wrong_usn_budget_is_per_person_across_links(staff_client, session, make_member_client):
    from app.claims import service as claim_service
    from tests.test_claim_identity import _shared_link

    _import(staff_client, session)
    pid = _ids(session)["Asha Rao"]
    t1 = _shared_link(staff_client, pid)
    t2 = _shared_link(staff_client, pid)
    from app.models import SingleUseLink

    l1, l2 = sorted(_live_links(session, pid), key=lambda l: l.id)
    for _ in range(3):
        claim_service.record_wrong_usn(session, l1.id)
    session.commit()
    for _ in range(2):
        claim_service.record_wrong_usn(session, l2.id)
    session.commit()
    session.expire_all()
    from app.auth import tokens

    assert all(l.expires_at <= tokens.utcnow() for l in _live_links(session, pid))
    user = make_member_client("someone@example.com")
    for t in (t1, t2):
        r = _confirm(user, t, usn="4JN22CD001")
        assert r.status_code == 400
    # staff reissue: a fresh link works and the count restarts
    t3 = _shared_link(staff_client, pid)
    r = _confirm(user, t3, usn="4JN22CD001")
    assert r.status_code == 201 and r.json()["status"] == "pending"


def test_queue_skips_pending_and_account_attached(staff_client, session):
    _import(staff_client, session)
    ids = _ids(session)
    a1, a2 = Account(email="a1@example.com"), Account(email="a2@example.com", person_id=ids["Asha Rao"])
    session.add_all([a1, a2])
    session.flush()
    session.add(ClaimRequest(person_id=ids["Ravi K"], account_id=a1.id, status=ClaimStatus.pending,
                             send_mode=LinkSendMode.shared, usn_matched=True, email_matched=False))
    session.commit()
    r = staff_client.post("/api/staff/invites/send", json={"person_ids": [ids["Ravi K"], ids["Asha Rao"]]})
    assert r.json() == {"queued": 0, "skipped_no_email": 0, "skipped_claimed": 2}


def test_export_csv_escapes_formula_names(staff_client, session):
    _import(staff_client, session)
    session.get(Person, _ids(session)["Mita S"]).display_name = "=HYPERLINK(\"x\")"
    session.commit()
    r = staff_client.get("/api/staff/invites/export.csv")
    names = [x[0] for x in list(csv.reader(io.StringIO(r.text)))[1:]]
    assert "'=HYPERLINK(\"x\")" in names and not any(n.startswith("=") for n in names)


def test_budget_void_keeps_email_link_alive(staff_client, session, make_member_client):
    from app.claims import service as claim_service
    from tests.test_claim_identity import _email_link, _shared_link

    _import(staff_client, session)
    pid = _ids(session)["Asha Rao"]
    _shared_link(staff_client, pid)
    _shared_link(staff_client, pid)
    email_tok = _email_link(session, pid)
    shared = [l for l in _live_links(session, pid) if l.send_mode == LinkSendMode.shared]
    assert len(shared) == 2
    for l, n in ((shared[0], 3), (shared[1], 2)):
        for _ in range(n):
            claim_service.record_wrong_usn(session, l.id)
        session.commit()
    session.expire_all()
    from app.auth import tokens

    for l in _live_links(session, pid):
        if l.send_mode == LinkSendMode.shared:
            assert l.expires_at <= tokens.utcnow()
        else:
            assert l.expires_at > tokens.utcnow()
    user = make_member_client("asha@example.com")
    r = _confirm(user, email_tok)
    assert r.status_code == 201 and r.json()["status"] == "claimed"
