from datetime import date, datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models import (
    Account,
    Branch,
    ClaimRequest,
    ClaimStatus,
    DailyViewCount,
    InviteOutbox,
    LinkSendMode,
    OutboxStatus,
    Person,
    PersonOrigin,
    Visibility,
)
from app.pilot import stats
from app.seed import seed_demo
from tests.conftest import test_engine
from tests.test_claim_identity import _email_link, _import
from tests.test_import import staff_client  # noqa: F401

ROLE_URL = "/api/branches/CSE/roles/ml-engineer/pathway"


def _fresh_views() -> dict[str, int]:
    with Session(test_engine) as s:
        return {r.route: r.count for r in s.query(DailyViewCount).all()}


def _acct(session, email, person=None, **kw) -> Account:
    a = Account(email=email, person_id=person.id if person else None, **kw)
    session.add(a)
    session.commit()
    return a


def test_count_view_upserts_durably(session):
    stats.count_view(session, "pathway")
    stats.count_view(session, "pathway")
    stats.count_view(session, "twins")
    assert _fresh_views() == {"pathway": 2, "twins": 1}


def test_count_view_failure_is_swallowed(session, monkeypatch):
    def boom(*a, **k):
        raise RuntimeError("db down")

    monkeypatch.setattr(stats, "_upsert_view", boom)
    stats.count_view(session, "pathway")  # must not raise


def test_pathway_survives_view_count_failure(client, session, monkeypatch):
    seed_demo(session, n_people=120)

    def boom(*a, **k):
        raise RuntimeError("db down")

    monkeypatch.setattr(stats, "_upsert_view", boom)
    assert client.get(ROLE_URL).status_code == 200


def test_routes_count_views(client, session):
    seed_demo(session, n_people=120)
    client.get(ROLE_URL)
    client.get(ROLE_URL)
    client.post(
        "/api/twins",
        json={"branch_code": "CSE", "semester": 5, "items": ["Python", "DBMS", "Machine Learning"]},
    )
    assert _fresh_views() == {"pathway": 2, "twins": 1}


def test_touch_last_seen_once_per_day_and_durable(session):
    a = _acct(session, "x@example.com")
    stats.touch_last_seen(session, a)
    with Session(test_engine) as s:
        first = s.get(Account, a.id).last_seen_at
    assert first is not None
    stats.touch_last_seen(session, a)  # same day: no change
    with Session(test_engine) as s:
        assert s.get(Account, a.id).last_seen_at == first
    # an earlier date is refreshed
    yesterday = datetime.now(timezone.utc) - timedelta(days=1, minutes=1)
    with Session(test_engine) as s:
        s.get(Account, a.id).last_seen_at = yesterday
        s.commit()
    a.last_seen_at = yesterday
    stats.touch_last_seen(session, a)
    with Session(test_engine) as s:
        assert s.get(Account, a.id).last_seen_at > yesterday


def test_touch_does_not_commit_route_work(session):
    a = _acct(session, "y@example.com")
    session.add(Account(email="half-done@example.com"))  # pending, uncommitted
    stats.touch_last_seen(session, a)
    session.rollback()
    with Session(test_engine) as s:
        assert s.query(Account).filter_by(email="half-done@example.com").count() == 0
        assert s.get(Account, a.id).last_seen_at is not None


def test_authenticated_request_touches(member_client, session):
    member_client.get("/api/me")
    with Session(test_engine) as s:
        assert s.query(Account).filter_by(email="member@example.com").one().last_seen_at is not None


def test_members_forbidden_anon_unauthorized(member_client, client):
    assert member_client.get("/api/staff/pilot-stats").status_code == 403
    assert client.get("/api/staff/pilot-stats").status_code == 401


def test_stats_scenario(staff_client, session, make_member_client):
    _import(staff_client, session)  # imports people from GOOD fixture
    people = session.query(Person).all()
    imported = len(people)
    assert imported >= 3
    branch = session.query(Branch).filter_by(code="CSE").one()
    # invite 2 (one with two sent rows, one failed-only person is not counted)
    p1, p2, p3 = people[:3]
    for p, st in [(p1, OutboxStatus.sent), (p1, OutboxStatus.sent), (p2, OutboxStatus.sent), (p3, OutboxStatus.failed)]:
        session.add(InviteOutbox(person_id=p.id, to_email="a@example.com", link_url="u", status=st))
    # claim 1 and opt in
    p1.claimed = True
    p1.visibility = Visibility.public_campus
    alum = _acct(session, "alum@example.com", p1)
    # pending claim
    stu_p = Person(
        display_name="Stu", batch_year=datetime.now(timezone.utc).year + 2, branch_id=branch.id,
        visibility=Visibility.aggregate_only, origin=PersonOrigin.self_service,
    )
    session.add(stu_p)
    session.flush()
    stu = _acct(session, "stu@example.com", stu_p)
    session.add(ClaimRequest(person_id=p2.id, account_id=stu.id, send_mode=LinkSendMode.shared, usn_matched=True, email_matched=False, status=ClaimStatus.pending))
    session.commit()
    # old-seen account excluded from weekly_active
    alum.last_seen_at = datetime.now(timezone.utc) - timedelta(days=30)
    stu.last_seen_at = datetime.now(timezone.utc) - timedelta(days=1)
    session.commit()
    stats.count_view(session, "pathway")
    stats.count_view(session, "pathway")
    # an old row beyond 7d
    session.add(DailyViewCount(day=date.today() - timedelta(days=20), route="twins", count=9))
    session.commit()

    r = staff_client.get("/api/staff/pilot-stats")
    assert r.status_code == 200, r.text
    b = r.json()
    assert b["imported"] == imported
    assert b["invited"] == 2
    assert b["claimed"] == 1
    assert b["pending_claims"] == 1
    assert b["public_opt_ins"] == 1
    assert b["signups_alumni"] == 1
    assert b["signups_students"] == 1
    assert b["signups_no_profile"] == 1  # the staff account
    assert b["weekly_active"] >= 2  # stu + staff (just touched); alum is 30d old
    assert b["views_7d"] == {"pathway": 2, "twins": 0}
    # counts only: no ids or contact data
    assert set(b) == {
        "imported", "invited", "claimed", "pending_claims", "public_opt_ins",
        "signups_alumni", "signups_students", "signups_no_profile",
        "weekly_active", "views_7d", "students_with_target", "students_sharing",
        "discussions_30d",
    }
