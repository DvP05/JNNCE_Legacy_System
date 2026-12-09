import re

from app.config import settings
from app.models import Account, Branch, Consent, Person, PersonOrigin
from tests.test_pathway_service import add_job, make_branch, make_person

BODY = {
    "display_name": "Asha Rao", "batch_year": 2022, "branch_code": "CSE",
    "visibility": "aggregate_only", "consent_profile_storage": True, "confirm_adult": True,
}
NO_ORIGIN = {"Origin": ""}


def _staff(make_member_client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    return make_member_client("boss@example.com")


def _seed(session, name="Ravi Kumar"):
    b = session.query(Branch).filter_by(code="CSE").one_or_none() or make_branch(session, "CSE")
    p = make_person(session, b, name)
    add_job(session, p, "Data Analyst", "Acme")
    session.commit()
    return p


def _link(staff, pid) -> str:
    r = staff.post(f"/api/staff/people/{pid}/claim-link")
    assert r.status_code == 201, r.text
    body = r.json()
    assert body["expires_at"]
    m = re.fullmatch(re.escape(settings.public_base_url) + r"/claim#token=([\w-]+)", body["url"])
    assert m
    return m.group(1)


def _confirm(c, token, **over):
    body = {
        "token": token, "consent_profile_storage": True, "confirm_adult": True,
        "visibility": "public_campus", "consent_public_listing": True,
    }
    body.update(over)
    return c.post("/api/claim/confirm", json=body)


def test_claim_happy_path(session, make_member_client, monkeypatch):
    p = _seed(session)
    pid = p.id
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, pid)
    user = make_member_client("ravi@example.com")
    r = user.post("/api/claim/preview", json={"token": token})
    assert r.status_code == 200
    assert r.json() == {
        "display_name": "Ravi Kumar", "batch_year": 2022, "branch_code": "CSE", "events": 1,
        "needs_usn": False,
    }
    r = _confirm(user, token)
    assert r.status_code == 201
    assert r.json()["status"] == "claimed"
    assert r.json()["person"]["id"] == pid and r.json()["person"]["visibility"] == "public_campus"
    me = user.get("/api/me").json()
    assert me["person"]["id"] == pid
    evs = user.get("/api/me/events").json()
    assert len(evs) == 1 and evs[0]["name"] == "Data Analyst"
    session.expire_all()
    assert session.get(Person, pid).claimed is True
    acct = session.query(Account).filter_by(email="ravi@example.com").one()
    assert acct.person_id == pid and acct.adult_attested_at is not None
    purposes = {c.purpose.value for c in session.query(Consent).filter_by(account_id=acct.id)}
    assert purposes == {"profile_storage", "public_campus_listing"}


def test_claim_single_use(session, make_member_client, monkeypatch):
    p = _seed(session)
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, p.id)
    assert _confirm(make_member_client("a@example.com"), token).status_code == 201
    other = make_member_client("b@example.com")
    r = _confirm(other, token)
    assert r.status_code == 400 and r.json() == {"detail": "link invalid or expired"}
    assert other.post("/api/claim/preview", json={"token": token}).status_code == 400


def test_claim_rejects_account_with_profile(session, member_client, make_member_client, monkeypatch):
    p = _seed(session)
    pid = p.id
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, pid)
    r = _confirm(member_client, token)
    assert r.status_code == 409 and r.json() == {"detail": "your account already has a profile"}
    session.expire_all()
    assert session.get(Person, pid).claimed is False


def test_cannot_issue_for_self_service_or_owned(
    session, member_client, make_member_client, monkeypatch
):
    p = _seed(session)
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    self_id = session.query(Person).filter(Person.display_name == "Asha Rao").one().id
    staff = _staff(make_member_client, monkeypatch)
    msg = {"detail": "only unclaimed pre-loaded records can be claimed"}
    r = staff.post(f"/api/staff/people/{self_id}/claim-link")
    assert r.status_code == 422 and r.json() == msg
    # owned seed person
    owner = _seed(session, "Owned Person")
    from tests.conftest import attach_account

    attach_account(session, owner, "owner@example.com")
    r = staff.post(f"/api/staff/people/{owner.id}/claim-link")
    assert r.status_code == 422 and r.json() == msg
    assert staff.post("/api/staff/people/99999/claim-link").status_code == 404
    assert staff.post(f"/api/staff/people/{p.id}/claim-link").status_code == 201


def test_failed_claim_does_not_consume(session, make_member_client, monkeypatch):
    p = _seed(session)
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, p.id)
    user = make_member_client("ravi@example.com")
    r = _confirm(user, token, visibility="public_campus", consent_public_listing=False)
    assert r.status_code == 422 and r.json() == {"detail": "public listing requires consent"}
    r = user.post(
        "/api/claim/confirm",
        json={"token": token, "consent_profile_storage": True, "confirm_adult": False,
              "visibility": "aggregate_only"},
    )
    assert r.status_code == 422
    assert user.post("/api/claim/preview", json={"token": token}).status_code == 200
    assert user.get("/api/me").json()["person"] is None
    assert _confirm(user, token, visibility="aggregate_only", consent_public_listing=False).status_code == 201


def test_claimed_person_stays_counted(session, make_member_client, monkeypatch):
    from sqlalchemy import select

    from app.privacy import counted_person

    p = _seed(session)
    pid = p.id
    staff = _staff(make_member_client, monkeypatch)
    token = _link(staff, pid)
    assert _confirm(make_member_client("ravi@example.com"), token).status_code == 201
    session.expire_all()
    assert session.get(Person, pid).origin == PersonOrigin.seed
    assert pid in set(session.scalars(select(Person.id).where(counted_person())))


def test_member_cannot_issue_claim_link(session, member_client):
    p = _seed(session)
    r = member_client.post(f"/api/staff/people/{p.id}/claim-link")
    assert r.status_code == 403 and r.json() == {"detail": "staff only"}


def test_claim_requires_sign_in(client):
    assert client.post("/api/claim/preview", json={"token": "x"}).status_code == 401
    assert client.post("/api/claim/confirm", json={"token": "x"}).status_code in (401, 403)


def test_second_link_for_same_person_is_400(session, make_member_client, monkeypatch):
    pid = _seed(session).id
    staff = _staff(make_member_client, monkeypatch)
    t1, t2 = _link(staff, pid), _link(staff, pid)
    x, y = make_member_client("x@example.com"), make_member_client("y@example.com")
    assert _confirm(x, t1).status_code == 201
    r = _confirm(y, t2)
    assert r.status_code == 400 and r.json() == {"detail": "link invalid or expired"}


def test_token_max_length(make_member_client):
    c = make_member_client("t@example.com")
    assert c.post("/api/claim/preview", json={"token": "a" * 129}).status_code == 422
    assert _confirm(c, "a" * 129).status_code == 422
    assert c.post("/api/vouch/preview", json={"token": "a" * 129}).status_code == 422
