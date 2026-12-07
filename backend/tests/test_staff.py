from app.config import settings
from app.models import Branch, Person
from tests.test_pathway_service import make_branch, make_person

BODY = {
    "display_name": "Asha Rao", "batch_year": 2022, "branch_code": "CSE",
    "visibility": "aggregate_only", "consent_profile_storage": True, "confirm_adult": True,
}
NO_ORIGIN = {"Origin": ""}


def _staff(make_member_client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    return make_member_client("boss@example.com")


def _member(session, member_client):
    b = session.query(Branch).filter_by(code="CSE").one_or_none() or make_branch(session, "CSE")
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    return b


def _pid(session) -> int:
    return session.query(Person).filter(Person.display_name == "Asha Rao").one().id


def test_member_forbidden(member_client, session):
    _member(session, member_client)
    pid = _pid(session)
    for r in (
        member_client.get("/api/staff/people"),
        member_client.post(f"/api/staff/people/{pid}/verify"),
        member_client.post(f"/api/staff/people/{pid}/unverify"),
    ):
        assert r.status_code == 403 and r.json() == {"detail": "staff only"}


def test_anonymous_401(client):
    assert client.get("/api/staff/people").status_code == 401


def test_pending_verify_unverify(member_client, make_member_client, session, monkeypatch):
    _member(session, member_client)
    staff = _staff(make_member_client, monkeypatch)
    pid = _pid(session)
    rows = staff.get("/api/staff/people").json()
    assert len(rows) == 1
    row = rows[0]
    assert row["person_id"] == pid and row["email"] == "member@example.com"
    assert row["branch_code"] == "CSE" and row["origin"] == "self_service"
    assert row["counted"] is False and row["via"] is None and row["created_at"]

    r = staff.post(f"/api/staff/people/{pid}/verify")
    assert r.status_code == 200
    assert r.json()["counted"] is True and r.json()["via"] == "staff"
    assert staff.get("/api/staff/people").json() == []
    ver = staff.get("/api/staff/people?state=verified").json()
    assert [x["person_id"] for x in ver] == [pid]
    assert len(staff.get("/api/staff/people?state=all").json()) == 1
    assert member_client.get("/api/me/trust").json()["via"] == "staff"

    p = session.get(Person, pid)
    session.refresh(p)
    first = p.verified_at
    assert first is not None and p.verified_by_account_id is not None
    staff.post(f"/api/staff/people/{pid}/verify")
    session.refresh(p)
    assert p.verified_at == first

    r = staff.post(f"/api/staff/people/{pid}/unverify")
    assert r.status_code == 200
    assert r.json()["counted"] is False and r.json()["via"] is None
    session.refresh(p)
    assert p.verified_at is None and p.verified_by_account_id is None
    assert staff.post(f"/api/staff/people/{pid}/unverify").status_code == 200
    assert len(staff.get("/api/staff/people").json()) == 1


def test_branch_filter(member_client, make_member_client, session, monkeypatch):
    _member(session, member_client)
    staff = _staff(make_member_client, monkeypatch)
    assert len(staff.get("/api/staff/people?branch_code=CSE").json()) == 1
    make_branch(session, "ECE")
    session.commit()
    assert staff.get("/api/staff/people?branch_code=ECE").json() == []
    r = staff.get("/api/staff/people?branch_code=ZZZ")
    assert r.status_code == 422 and r.json() == {"detail": "unknown branch"}


def test_bad_state_422(make_member_client, monkeypatch):
    staff = _staff(make_member_client, monkeypatch)
    assert staff.get("/api/staff/people?state=nope").status_code == 422


def test_seed_person_422(make_member_client, session, monkeypatch):
    b = make_branch(session, "CSE")
    p = make_person(session, b, "Ravi")
    session.commit()
    staff = _staff(make_member_client, monkeypatch)
    for action in ("verify", "unverify"):
        r = staff.post(f"/api/staff/people/{p.id}/{action}")
        assert r.status_code == 422
        assert r.json() == {"detail": "only self-service profiles need verification"}


def test_unknown_person_404(make_member_client, monkeypatch):
    staff = _staff(make_member_client, monkeypatch)
    assert staff.post("/api/staff/people/9999/verify").status_code == 404


def test_origin_guard(member_client, make_member_client, session, monkeypatch):
    _member(session, member_client)
    staff = _staff(make_member_client, monkeypatch)
    pid = _pid(session)
    r = staff.post(f"/api/staff/people/{pid}/verify", headers={"Origin": "http://evil.example"})
    assert r.status_code == 403 and r.json()["detail"] == "bad origin"


def test_staff_revoked_when_removed_from_admin_emails(make_member_client, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    staff = make_member_client("boss@example.com")
    assert staff.get("/api/staff/people").status_code == 200
    assert staff.get("/api/me").json()["account"]["role"] == "staff"
    monkeypatch.setattr(settings, "admin_emails", [])
    r = staff.get("/api/staff/people")
    assert r.status_code == 403 and r.json() == {"detail": "staff only"}
    assert staff.get("/api/me").json()["account"]["role"] == "member"
