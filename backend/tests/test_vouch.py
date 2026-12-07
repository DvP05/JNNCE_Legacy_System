from datetime import timedelta

from app import links
from app.auth import tokens
from app.models import Account, Branch, LinkPurpose, Person, PersonOrigin, Vouch, Visibility
from tests.conftest import attach_account
from tests.test_pathway_service import make_branch, make_person

BODY = {
    "display_name": "Asha Rao", "batch_year": 2022, "branch_code": "CSE",
    "visibility": "aggregate_only", "consent_profile_storage": True, "confirm_adult": True,
}


def _setup(session, member_client, **over):
    b = session.query(Branch).filter_by(code="CSE").one_or_none() or make_branch(session, "CSE")
    session.commit()
    assert member_client.post("/api/me/profile", json={**BODY, **over}).status_code == 201
    return b


def _link(member_client) -> str:
    r = member_client.post("/api/me/vouch-links")
    assert r.status_code == 201
    return r.json()["url"].split("#token=")[1]


def _seed(session, b, name="Ravi", batch=2022):
    p = make_person(session, b, name, batch_year=batch)
    session.commit()
    return p


def test_create_link_and_trust(member_client, session):
    _setup(session, member_client)
    r = member_client.post("/api/me/vouch-links")
    assert r.status_code == 201
    assert r.json()["url"].startswith("http://localhost:3000/vouch#token=")
    assert r.json()["expires_at"]
    t = member_client.get("/api/me/trust").json()
    assert t == {"counted": False, "via": None, "vouches_received": 0,
                 "vouches_given": 0, "open_links": 1}


def test_link_requires_profile(member_client):
    r = member_client.post("/api/me/vouch-links")
    assert r.status_code == 409 and r.json() == {"detail": "create your profile first"}


def test_link_limit_3(member_client, session):
    _setup(session, member_client)
    for _ in range(3):
        assert member_client.post("/api/me/vouch-links").status_code == 201
    r = member_client.post("/api/me/vouch-links")
    assert r.status_code == 429 and r.json() == {"detail": "too many open vouch links"}


def test_preview_requires_sign_in(client, member_client, session):
    _setup(session, member_client)
    tok = _link(member_client)
    assert client.post("/api/vouch/preview", json={"token": tok}).status_code == 401


def test_preview(member_client, session, make_member_client):
    b = _setup(session, member_client)
    tok = _link(member_client)
    v = attach_account(session, _seed(session, b), "v@example.com")
    r = v.post("/api/vouch/preview", json={"token": tok})
    assert r.status_code == 200
    assert r.json() == {"display_name": "Asha Rao", "batch_year": 2022, "branch_code": "CSE"}
    r = v.post("/api/vouch/preview", json={"token": "nope"})
    assert r.status_code == 400 and r.json() == {"detail": "link invalid or expired"}


def test_vouch_makes_counted(member_client, session):
    b = _setup(session, member_client)
    tok = _link(member_client)
    v = attach_account(session, _seed(session, b), "v@example.com")
    r = v.post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 201 and r.json() == {"status": "vouched"}
    t = member_client.get("/api/me/trust").json()
    assert t["counted"] is True and t["via"] == "vouch"
    assert t["vouches_received"] == 1 and t["open_links"] == 0
    assert v.get("/api/me/trust").json()["via"] == "seed"
    assert v.get("/api/me/trust").json()["vouches_given"] == 1


def test_vouch_link_single_use(member_client, session):
    b = _setup(session, member_client)
    tok = _link(member_client)
    v1 = attach_account(session, _seed(session, b, "R1"), "v1@example.com")
    v2 = attach_account(session, _seed(session, b, "R2"), "v2@example.com")
    assert v1.post("/api/vouch/confirm", json={"token": tok}).status_code == 201
    r = v2.post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 400 and r.json() == {"detail": "link invalid or expired"}


def test_vouch_link_expires_after_7_days(member_client, session, monkeypatch):
    b = _setup(session, member_client)
    tok = _link(member_client)
    v = attach_account(session, _seed(session, b), "v@example.com")
    real = tokens.utcnow
    monkeypatch.setattr(tokens, "utcnow", lambda: real() + timedelta(days=7, seconds=5))
    assert v.post("/api/vouch/confirm", json={"token": tok}).status_code == 400
    assert v.post("/api/vouch/preview", json={"token": tok}).status_code == 400


def test_confirm_requires_sign_in(client, member_client, session):
    _setup(session, member_client)
    assert client.post("/api/vouch/confirm", json={"token": _link(member_client)}).status_code == 401


def test_voucher_without_profile_409(member_client, session, make_member_client):
    _setup(session, member_client)
    tok = _link(member_client)
    r = make_member_client("noprofile@example.com").post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 409 and r.json() == {"detail": "create your profile first"}


def test_cannot_vouch_self(member_client, session):
    b = _setup(session, member_client)
    me = session.query(Person).one()
    me.verified_at = tokens.utcnow()
    session.commit()
    tok = _link(member_client)
    r = member_client.post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 422 and r.json() == {"detail": "you can't vouch for yourself"}


def test_untrusted_voucher_422(member_client, session, make_member_client):
    _setup(session, member_client)
    tok = _link(member_client)
    other = make_member_client("other@example.com")
    assert other.post("/api/me/profile", json=BODY).status_code == 201
    r = other.post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 422
    assert r.json() == {"detail": "only pre-loaded or staff-verified profiles can vouch"}


def test_staff_verified_can_vouch(member_client, session, make_member_client):
    _setup(session, member_client)
    tok = _link(member_client)
    other = make_member_client("other@example.com")
    assert other.post("/api/me/profile", json=BODY).status_code == 201
    p = session.get(Person, session.query(Account).filter_by(email="other@example.com").one().person_id)
    p.verified_at = tokens.utcnow()
    session.commit()
    assert other.post("/api/vouch/confirm", json={"token": tok}).status_code == 201
    assert other.get("/api/me/trust").json()["via"] == "staff"


def test_branch_and_batch_rule(member_client, session):
    _setup(session, member_client)
    ece = make_branch(session, "ECE")
    far = _seed(session, session.query(Branch).filter_by(code="CSE").one(), "Far", batch=2024)
    other_branch = _seed(session, ece, "Ece")
    near = _seed(session, session.query(Branch).filter_by(code="CSE").one(), "Near", batch=2023)
    tok = _link(member_client)
    msg = "you can only vouch for batchmates in your branch (±1 year)"
    for p, e in ((far, "a@example.com"), (other_branch, "b@example.com")):
        r = attach_account(session, p, e).post("/api/vouch/confirm", json={"token": tok})
        assert r.status_code == 422 and r.json() == {"detail": msg}
    assert attach_account(session, near, "c@example.com").post(
        "/api/vouch/confirm", json={"token": tok}).status_code == 201


def test_failed_confirm_does_not_consume(member_client, session):
    b = _setup(session, member_client)
    tok = _link(member_client)
    far = attach_account(session, _seed(session, b, "Far", batch=2030), "f@example.com")
    assert far.post("/api/vouch/confirm", json={"token": tok}).status_code == 422
    ok = attach_account(session, _seed(session, b, "Ok"), "ok@example.com")
    assert ok.post("/api/vouch/confirm", json={"token": tok}).status_code == 201


def test_limit_10(member_client, session):
    b = _setup(session, member_client)
    voucher = _seed(session, b, "Busy")
    for i in range(10):
        s = _seed(session, b, f"S{i}")
        session.add(Vouch(voucher_person_id=voucher.id, vouchee_person_id=s.id))
    session.commit()
    tok = _link(member_client)
    v = attach_account(session, voucher, "busy@example.com")
    r = v.post("/api/vouch/confirm", json={"token": tok})
    assert r.status_code == 422 and r.json() == {"detail": "you've reached the limit of 10 vouches"}


def test_already_vouched_409(member_client, session):
    b = _setup(session, member_client)
    v = attach_account(session, _seed(session, b), "v@example.com")
    assert v.post("/api/vouch/confirm", json={"token": _link(member_client)}).status_code == 201
    r = v.post("/api/vouch/confirm", json={"token": _link(member_client)})
    assert r.status_code == 409 and r.json() == {"detail": "you've already vouched for them"}


def test_vouches_given_list_and_withdraw(member_client, session):
    b = _setup(session, member_client)
    v = attach_account(session, _seed(session, b), "v@example.com")
    v.post("/api/vouch/confirm", json={"token": _link(member_client)})
    rows = v.get("/api/me/vouches-given").json()
    assert len(rows) == 1
    assert rows[0]["display_name"] == "Asha Rao" and rows[0]["batch_year"] == 2022
    assert set(rows[0]) == {"vouch_id", "display_name", "batch_year", "created_at"}
    assert member_client.delete(f"/api/me/vouches-given/{rows[0]['vouch_id']}").status_code == 404
    assert v.delete(f"/api/me/vouches-given/{rows[0]['vouch_id']}").status_code == 204
    assert v.get("/api/me/vouches-given").json() == []
    assert member_client.get("/api/me/trust").json()["counted"] is False


def test_trust_via_seed(session):
    b = make_branch(session, "CSE")
    c = attach_account(session, make_person(session, b, "Seedy"), "s@example.com")
    assert c.get("/api/me/trust").json()["via"] == "seed"


def test_trust_no_profile(member_client):
    assert member_client.get("/api/me/trust").json() == {
        "counted": False, "via": None, "vouches_received": 0, "vouches_given": 0, "open_links": 0}


def test_links_unit(session):
    b = make_branch(session, "CSE")
    p = make_person(session, b, "X")
    raw = links.issue(session, LinkPurpose.vouch, p.id, None, timedelta(days=1))
    assert links.peek(session, LinkPurpose.claim, raw) is None
    assert links.peek(session, LinkPurpose.vouch, raw) is not None
