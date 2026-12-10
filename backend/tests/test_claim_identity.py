import re

from sqlalchemy.orm import Session

from app.claims import service as claim_service
from app.config import settings
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    Consent,
    LinkSendMode,
    Person,
    SingleUseLink,
    Visibility,
)
from tests.conftest import test_engine
from tests.test_claims import _seed
from tests.test_import import GOOD, GOOD_EVENTS, commit, files, staff_client  # noqa: F401

WRONG_USN = {"detail": "That USN doesn't match this record."}
WAITING = {"detail": "Your claim is waiting for staff approval."}


def _import(staff_client, session, name="Asha Rao") -> int:
    commit(staff_client, files(GOOD, GOOD_EVENTS))
    return session.query(Person).filter_by(display_name=name).one().id


def _shared_link(staff_client, pid) -> str:
    r = staff_client.post(f"/api/staff/people/{pid}/claim-link")
    assert r.status_code == 201, r.text
    m = re.fullmatch(re.escape(settings.public_base_url) + r"/claim#token=([\w-]+)", r.json()["url"])
    return m.group(1)


def _email_link(session, pid) -> str:
    staff = session.query(Account).filter_by(email="boss@example.com").one()
    url, _ = claim_service.issue_claim_link(session, staff, pid, LinkSendMode.email)
    session.commit()
    return url.split("#token=")[1]


def _confirm(c, token, **over):
    body = {
        "token": token, "consent_profile_storage": True, "confirm_adult": True,
        "visibility": "public_campus", "consent_public_listing": True,
    }
    body.update(over)
    return c.post("/api/claim/confirm", json=body)


def _durable(session) -> None:
    """Drop anything the route forgot to commit (conftest shares one session)."""
    session.rollback()
    session.expire_all()


def _fresh_person(pid) -> Person | None:
    with Session(test_engine) as s:
        return s.get(Person, pid)


def _pending(make_member_client, staff_client, session, email="stranger@example.com"):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client(email)
    r = _confirm(user, token, usn="4JN22CD001")
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending"
    return pid, user


def test_email_invite_matching_email_claims_immediately(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _email_link(session, pid)
    user = make_member_client("ASHA@example.com")
    r = _confirm(user, token)
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["status"] == "claimed"
    assert body["person"]["id"] == pid and body["person"]["visibility"] == "public_campus"
    _durable(session)
    p = session.get(Person, pid)
    assert p.claimed is True and p.visibility == Visibility.public_campus
    assert session.query(ClaimRequest).count() == 0
    assert user.get("/api/me").json()["claim_pending"] is False


def test_email_invite_other_email_goes_pending(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _email_link(session, pid)
    user = make_member_client("someone-else@example.com")
    r = _confirm(user, token)
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending"
    assert r.json()["person"]["visibility"] == "aggregate_only"
    _durable(session)
    cr = session.query(ClaimRequest).one()
    assert cr.person_id == pid and cr.status == ClaimStatus.pending
    assert cr.send_mode == LinkSendMode.email
    assert cr.email_matched is False and cr.usn_matched is False
    assert session.get(SingleUseLink, cr.link_id).used_at is not None
    p = session.get(Person, pid)
    assert p.claimed is False and p.visibility == Visibility.aggregate_only
    acct = session.query(Account).filter_by(email="someone-else@example.com").one()
    assert acct.person_id == pid
    purposes = {c.purpose.value for c in session.query(Consent).filter_by(account_id=acct.id)}
    assert purposes == {"profile_storage"}
    me = user.get("/api/me").json()
    assert me["claim_pending"] is True and me["person"]["id"] == pid
    # durable outside the shared session too
    fresh = _fresh_person(pid)
    assert fresh.claimed is False and fresh.visibility == Visibility.aggregate_only


def test_shared_link_requires_correct_usn(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("asha@example.com")  # even the matching email needs the USN
    r = _confirm(user, token, usn=None)
    assert r.status_code == 422 and r.json() == WRONG_USN
    r = _confirm(user, token, usn="4JN19CD999")
    assert r.status_code == 422 and r.json() == WRONG_USN
    r = _confirm(user, token, usn="4JN19CD002")  # someone else's USN
    assert r.status_code == 422 and r.json() == WRONG_USN
    r = _confirm(user, token, usn=" 4jn22cd001 ")
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending"
    _durable(session)
    cr = session.query(ClaimRequest).one()
    assert cr.usn_matched is True and cr.send_mode == LinkSendMode.shared
    assert session.get(Person, pid).claimed is False


def test_wrong_usn_does_not_consume_link(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("x@example.com")
    assert _confirm(user, token, usn="4JN19CD999").status_code == 422
    _durable(session)
    assert session.query(SingleUseLink).filter_by(person_id=pid).one().used_at is None
    assert user.get("/api/me").json()["person"] is None
    assert user.post("/api/claim/preview", json={"token": token}).status_code == 200
    assert _confirm(user, token, usn="4JN22CD001").status_code == 201


def test_wrong_usn_attempts_are_rate_limited(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("x@example.com")
    limit = settings.claim_per_ip_per_10min
    codes = [_confirm(user, token, usn=f"4JN19CD{i:03d}").status_code for i in range(100, 125)]
    # 5 wrong USNs, then the link is void (400), then the per-IP limiter (429)
    assert codes[:5] == [422] * 5
    assert codes[5:limit] == [400] * (limit - 5)
    assert codes[limit:] == [429] * (25 - limit)
    assert _confirm(user, token, usn="4JN22CD001").status_code == 429


def test_pending_person_stays_aggregate_only_and_cannot_go_public(
    staff_client, session, make_member_client
):
    pid, user = _pending(make_member_client, staff_client, session)
    assert session.get(Person, pid).visibility == Visibility.aggregate_only
    r = user.patch(
        "/api/me/profile", json={"visibility": "public_campus", "consent_public_listing": True}
    )
    assert r.status_code == 409 and r.json() == WAITING
    _durable(session)
    assert session.get(Person, pid).visibility == Visibility.aggregate_only
    acct = session.query(Account).filter_by(email="stranger@example.com").one()
    purposes = {c.purpose.value for c in session.query(Consent).filter_by(account_id=acct.id)}
    assert purposes == {"profile_storage"}
    # R6: no profile edit of any kind while pending
    for patch in ({"visibility": "aggregate_only"}, {"display_name": "Someone Else"}):
        r = user.patch("/api/me/profile", json=patch)
        assert r.status_code == 409 and r.json() == WAITING
    _durable(session)
    assert session.get(Person, pid).display_name == "Asha Rao"


def test_pending_claimant_can_view_but_not_edit_events(staff_client, session, make_member_client):
    pid, user = _pending(make_member_client, staff_client, session)
    evs = user.get("/api/me/events")
    assert evs.status_code == 200 and len(evs.json()) == 2  # viewing is fine
    before = sorted((e["id"], e["kind"], e["name"]) for e in evs.json())
    ev_id = evs.json()[0]["id"]
    new_ev = {"kind": "job", "name": "Data Analyst", "org_name": "Acme"}
    for r in (
        user.post("/api/me/events", json=new_ev),
        user.patch(f"/api/me/events/{ev_id}", json=new_ev),
        user.delete(f"/api/me/events/{ev_id}"),
    ):
        assert r.status_code == 409 and r.json() == WAITING
    _durable(session)
    after = sorted((e["id"], e["kind"], e["name"]) for e in user.get("/api/me/events").json())
    assert after == before


def test_pending_claimant_cannot_write_or_delete_explainers(
    staff_client, session, make_member_client
):
    from app.models import Entity, EntityKind, ExplainerStatus, RoleExplainer

    pid, user = _pending(make_member_client, staff_client, session)
    body = "I spend most mornings cleaning data and the afternoons talking to people. " * 2
    r = user.post("/api/me/explainers", json={"role_key": "software-engineer", "body": body})
    assert r.status_code == 409 and r.json() == WAITING
    role = session.query(Entity).filter_by(kind=EntityKind.role).first()
    ex = RoleExplainer(author_person_id=pid, role_entity_id=role.id, body=body,
                       status=ExplainerStatus.pending)
    session.add(ex)
    session.commit()
    ex_id = ex.id
    r = user.delete(f"/api/me/explainers/{ex_id}")
    assert r.status_code == 409 and r.json() == WAITING
    _durable(session)
    assert session.get(RoleExplainer, ex_id) is not None


def test_pending_claim_without_public_consent_still_reaches_pending(
    staff_client, session, make_member_client
):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("x@example.com")
    r = _confirm(user, token, usn="4JN22CD001", consent_public_listing=False)
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "pending"
    assert r.json()["person"]["visibility"] == "aggregate_only"


def test_shared_link_records_email_match(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("Asha@Example.com")
    assert _confirm(user, token, usn="4JN22CD001").json()["status"] == "pending"
    _durable(session)
    cr = session.query(ClaimRequest).one()
    assert cr.usn_matched is True and cr.email_matched is True


def test_link_is_void_after_five_wrong_usns(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    token = _shared_link(staff_client, pid)
    user = make_member_client("x@example.com")
    for i in range(4):
        assert _confirm(user, token, usn=f"4JN19CD{900 + i}").json() == WRONG_USN
    # the count is durable even though each failed confirm rolls back
    _durable(session)
    assert session.query(SingleUseLink).filter_by(person_id=pid).one().failed_attempts == 4
    assert user.post("/api/claim/preview", json={"token": token}).status_code == 200
    assert _confirm(user, token, usn="4JN19CD999").json() == WRONG_USN  # 5th
    bad = {"detail": "link invalid or expired"}
    assert user.post("/api/claim/preview", json={"token": token}).json() == bad
    r = _confirm(user, token, usn="4JN22CD001")  # even the right USN now
    assert r.status_code == 400 and r.json() == bad
    _durable(session)
    assert session.get(Person, pid).claimed is False
    assert session.query(ClaimRequest).count() == 0
    assert user.get("/api/me").json()["person"] is None
    # staff can issue a fresh link
    fresh = _shared_link(staff_client, pid)
    assert _confirm(user, fresh, usn="4JN22CD001").json()["status"] == "pending"


def test_pending_person_never_named_publicly(staff_client, session, make_member_client):
    pid, _ = _pending(make_member_client, staff_client, session)
    anon = staff_client.__class__(staff_client.app)
    roles = anon.get("/api/branches/CSE/roles").json()
    assert all(r["name"] != "Software Engineer" for r in roles)
    twins = anon.post(
        "/api/twins",
        json={"branch_code": "CSE", "semester": 8, "items": ["Python", "SQL", "Zoho"]},
    )
    assert "Asha Rao" not in twins.text and f'"person_id":{pid}' not in twins.text
    pathway = anon.get("/api/branches/CSE/roles/software-engineer/pathway")
    assert pathway.status_code in (200, 404)
    assert "Asha Rao" not in pathway.text
    if pathway.status_code == 200:
        assert pathway.json()["seniors"] == []


def test_pending_claimant_cannot_vouch(staff_client, session, make_member_client):
    _, user = _pending(make_member_client, staff_client, session)
    other = _seed(session, "Batch Mate")
    other.batch_year = 2023
    session.commit()
    from tests.conftest import attach_account

    mate = attach_account(session, other, "mate@example.com")
    url = mate.post("/api/me/vouch-links").json()["url"]
    vt = url.split("#token=")[1]
    r = user.post("/api/vouch/confirm", json={"token": vt})
    assert r.status_code == 409 and r.json() == WAITING


def test_pending_claimant_erase_keeps_the_record(staff_client, session, make_member_client):
    pid, user = _pending(make_member_client, staff_client, session)
    r = user.request("DELETE", "/api/me", json={"confirm": "stranger@example.com"})
    assert r.status_code == 204, r.text
    _durable(session)
    p = session.get(Person, pid)
    assert p is not None and p.claimed is False
    assert session.query(ClaimRequest).count() == 0
    assert session.query(Account).filter_by(email="stranger@example.com").count() == 0
    # claimable again
    assert staff_client.post(f"/api/staff/people/{pid}/claim-link").status_code == 201


def test_staff_approve_then_member_can_go_public(staff_client, session, make_member_client):
    pid, user = _pending(make_member_client, staff_client, session)
    rows = staff_client.get("/api/staff/claims?status=pending").json()
    assert len(rows) == 1
    row = rows[0]
    assert row["person_id"] == pid and row["display_name"] == "Asha Rao"
    assert row["batch_year"] == 2023 and row["claimant_email"] == "stranger@example.com"
    assert row["send_mode"] == "shared" and row["usn_matched"] is True
    assert row["email_matched"] is False and row["created_at"]
    assert set(row) == {
        "id", "person_id", "display_name", "batch_year", "claimant_email", "send_mode",
        "usn_matched", "email_matched", "created_at",
    }
    r = staff_client.post(f"/api/staff/claims/{row['id']}/approve")
    assert r.status_code == 204
    _durable(session)
    cr = session.get(ClaimRequest, row["id"])
    staff = session.query(Account).filter_by(email="boss@example.com").one()
    assert cr.status == ClaimStatus.approved and cr.decided_at is not None
    assert cr.decided_by_account_id == staff.id
    assert session.get(Person, pid).claimed is True
    assert _fresh_person(pid).claimed is True
    assert staff_client.get("/api/staff/claims?status=pending").json() == []
    assert len(staff_client.get("/api/staff/claims?status=approved").json()) == 1
    assert user.get("/api/me").json()["claim_pending"] is False
    r = user.patch(
        "/api/me/profile", json={"visibility": "public_campus", "consent_public_listing": True}
    )
    assert r.status_code == 200, r.text
    _durable(session)
    assert session.get(Person, pid).visibility == Visibility.public_campus
    # now a public holder: the role is listed (a cohort of one stays below K_MIN for seniors)
    anon = staff_client.__class__(staff_client.app)
    assert any(r["name"] == "Software Engineer" for r in anon.get("/api/branches/CSE/roles").json())
    # and approved members may edit again
    assert user.patch("/api/me/profile", json={"display_name": "Asha R"}).status_code == 200
    assert staff_client.post(f"/api/staff/claims/{row['id']}/approve").json() == {
        "detail": "Already decided."
    }
    assert staff_client.post(f"/api/staff/claims/{row['id']}/reject").status_code == 409


def test_staff_reject_detaches_account_and_person_is_claimable_again(
    staff_client, session, make_member_client
):
    pid, user = _pending(make_member_client, staff_client, session)
    cid = staff_client.get("/api/staff/claims").json()[0]["id"]
    assert staff_client.post(f"/api/staff/claims/{cid}/reject").status_code == 204
    _durable(session)
    cr = session.get(ClaimRequest, cid)
    assert cr.status == ClaimStatus.rejected and cr.decided_at is not None
    p = session.get(Person, pid)
    assert p.claimed is False and p.visibility == Visibility.aggregate_only
    acct = session.query(Account).filter_by(email="stranger@example.com").one()
    assert acct.person_id is None
    assert session.query(Consent).filter_by(account_id=acct.id, withdrawn_at=None).count() == 0
    me = user.get("/api/me").json()
    assert me["person"] is None and me["claim_pending"] is False
    r = staff_client.post(f"/api/staff/claims/{cid}/reject")
    assert r.status_code == 409 and r.json() == {"detail": "Already decided."}
    # claimable again, by the real alumnus via an email invite
    token = _email_link(session, pid)
    real = make_member_client("asha@example.com")
    assert _confirm(real, token).json()["status"] == "claimed"


def test_decide_unknown_claim_is_404(staff_client):
    assert staff_client.post("/api/staff/claims/9999/approve").status_code == 404
    assert staff_client.post("/api/staff/claims/9999/reject").status_code == 404


def test_preview_never_returns_usn_or_email(staff_client, session, make_member_client):
    pid = _import(staff_client, session)
    user = make_member_client("x@example.com")
    shared = user.post("/api/claim/preview", json={"token": _shared_link(staff_client, pid)})
    emailed = user.post("/api/claim/preview", json={"token": _email_link(session, pid)})
    assert shared.json() == {
        "display_name": "Asha Rao", "batch_year": 2023, "branch_code": "CSE", "events": 2,
        "needs_usn": True,
    }
    assert emailed.json()["needs_usn"] is False
    for r in (shared, emailed):
        assert "4JN22CD001" not in r.text.upper() and "asha@example.com" not in r.text
    # the pending confirm / me responses don't leak them either
    r = _confirm(user, _shared_link(staff_client, pid), usn="4JN22CD001")
    me = user.get("/api/me")
    for resp in (r, me):
        assert "4JN22CD001" not in resp.text.upper() and "asha@example.com" not in resp.text


def test_phase2b_claim_without_contact_unchanged(session, make_member_client, monkeypatch):
    from tests.test_claims import _link, _staff

    pid = _seed(session).id
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, pid)
    user = make_member_client("ravi@example.com")
    assert user.post("/api/claim/preview", json={"token": token}).json()["needs_usn"] is False
    r = _confirm(user, token)
    assert r.status_code == 201
    assert r.json()["status"] == "claimed" and r.json()["person"]["id"] == pid
    _durable(session)
    assert session.get(Person, pid).claimed is True
    assert session.query(ClaimRequest).count() == 0


def test_member_cannot_list_or_decide_claims(staff_client, session, make_member_client):
    _, user = _pending(make_member_client, staff_client, session)
    cid = staff_client.get("/api/staff/claims").json()[0]["id"]
    for r in (
        user.get("/api/staff/claims?status=pending"),
        user.post(f"/api/staff/claims/{cid}/approve"),
        user.post(f"/api/staff/claims/{cid}/reject"),
    ):
        assert r.status_code == 403 and r.json() == {"detail": "staff only"}
    anon = staff_client.__class__(staff_client.app)
    assert anon.get("/api/staff/claims").status_code == 401
    _durable(session)
    assert session.get(ClaimRequest, cid).status == ClaimStatus.pending


def test_pending_claimant_cannot_create_vouch_link(staff_client, session, make_member_client):
    pid, user = _pending(make_member_client, staff_client, session)
    r = user.post("/api/me/vouch-links")
    assert r.status_code == 409 and r.json() == WAITING
