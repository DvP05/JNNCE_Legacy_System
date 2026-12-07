from datetime import UTC, datetime

from app.config import settings
from app.models import (
    Branch,
    Event,
    Person,
    PersonOrigin,
    RoleExplainer,
    Visibility,
)
from app.pathway.service import role_pathway
from tests.conftest import attach_account
from tests.test_pathway_service import add_job, cohort, make_branch, make_person

BODY = "I spend most mornings cleaning data and the afternoons talking to stakeholders. " * 2
ROLE = "data-analyst"


def _branch(session):
    return session.query(Branch).filter_by(code="CSE").one_or_none() or make_branch(session, "CSE")


def _author(session, email="auth@example.com", vis=Visibility.public_campus, name="Asha Rao"):
    p = make_person(session, _branch(session), name, visibility=vis)
    add_job(session, p, "Data Analyst", "Acme")
    session.commit()
    return p, attach_account(session, p, email)


def _staff(make_member_client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    return make_member_client("boss@example.com")


def _write(c, body=BODY, role=ROLE):
    return c.post("/api/me/explainers", json={"role_key": role, "body": body})


def _publish(session, make_member_client, monkeypatch, eid):
    staff = _staff(make_member_client, monkeypatch)
    r = staff.post(f"/api/staff/explainers/{eid}/publish")
    assert r.status_code == 200, r.text
    return staff


def test_pending_not_public(session, make_member_client, client):
    _, a = _author(session)
    cohort(session, _branch(session), 5, role="Data Analyst")
    session.commit()
    r = _write(a)
    assert r.status_code == 201 and r.json()["status"] == "pending"
    assert role_pathway(session, "CSE", ROLE).explainers == []
    assert client.get(f"/api/branches/CSE/roles/{ROLE}/pathway").json()["explainers"] == []
    other = make_member_client("other@example.com")
    assert other.get("/api/me/explainers").json() == []
    assert other.get("/api/staff/explainers").status_code == 403


def test_publish_shows_with_public_name(session, make_member_client, monkeypatch, client):
    _, a = _author(session)
    eid = _write(a).json()["id"]
    _publish(session, make_member_client, monkeypatch, eid)
    out = client.get(f"/api/branches/CSE/roles/{ROLE}/pathway").json()
    assert out["suppressed"] is True
    [e] = out["explainers"]
    assert e["author_label"] == "Asha Rao"
    assert "author_batch_year" not in e
    assert e["role_key"] == ROLE and e["body"] == BODY.strip() and e["published_at"]


def test_aggregate_author_anonymous(session, make_member_client, monkeypatch):
    _, a = _author(session, vis=Visibility.aggregate_only)
    cohort(session, _branch(session), 5, role="Data Analyst")
    session.commit()
    eid = _write(a).json()["id"]
    _publish(session, make_member_client, monkeypatch, eid)
    res = role_pathway(session, "CSE", ROLE)
    assert [e.author_label for e in res.explainers] == ["A 2022 graduate"]
    assert "Asha" not in res.model_dump_json()


def test_must_hold_role(session):
    _, a = _author(session)
    r = _write(a, role="no-such-role")
    assert r.status_code == 422 and r.json() == {"detail": "you can only write about a role you've held"}
    p2 = make_person(session, _branch(session), "Other")
    add_job(session, p2, "Product Manager")
    session.commit()
    r = _write(a, role="product-manager")  # exists, but held by someone else
    assert r.status_code == 422 and r.json()["detail"] == "you can only write about a role you've held"
    p3 = make_person(session, _branch(session), "NoRole")
    session.commit()
    c3 = attach_account(session, p3, "norole@example.com")
    r = _write(c3)
    assert r.status_code == 422 and r.json()["detail"] == "you can only write about a role you've held"


def test_must_be_counted(session, member_client):
    session.add(_branch(session))
    session.commit()
    body = {
        "display_name": "Asha Rao", "batch_year": 2022, "branch_code": "CSE",
        "visibility": "aggregate_only", "consent_profile_storage": True, "confirm_adult": True,
    }
    assert _write(member_client).status_code == 409
    assert member_client.post("/api/me/profile", json=body).status_code == 201
    r = _write(member_client)
    assert r.status_code == 422
    assert r.json() == {"detail": "your profile must count before you can write an explainer"}
    assert member_client.get("/api/me/explainer-roles").json() == []


def test_roles_list_and_body_length(session):
    _, a = _author(session)
    assert a.get("/api/me/explainer-roles").json() == [{"role_key": ROLE, "role_name": "Data Analyst"}]
    for bad in ("short", "x" * 1501, " " * 200):
        r = _write(a, body=bad)
        assert r.status_code == 422, bad
        assert "between 80 and 1500" in r.json()["detail"]
    assert _write(a, body="  " + "y" * 80 + "  ").json()["status"] == "pending"


def test_one_live_per_role(session):
    _, a = _author(session)
    assert _write(a).status_code == 201
    r = _write(a)
    assert r.status_code == 409 and r.json() == {"detail": "you already have an explainer for this role"}


def test_reject_then_rewrite_ok(session, make_member_client, monkeypatch):
    _, a = _author(session)
    eid = _write(a).json()["id"]
    staff = _staff(make_member_client, monkeypatch)
    assert staff.post(f"/api/staff/explainers/{eid}/reject").status_code == 200
    r = staff.post(f"/api/staff/explainers/{eid}/publish")
    assert r.status_code == 409 and r.json() == {"detail": "already decided"}
    assert _write(a).status_code == 201
    mine = a.get("/api/me/explainers").json()
    assert sorted(m["status"] for m in mine) == ["pending", "rejected"]


def test_author_erasure_removes_explainers(session):
    p, a = _author(session)
    _write(a)
    pid = p.id
    r = a.request("DELETE", "/api/me", json={"confirm": "auth@example.com"})
    assert r.status_code == 204
    session.expire_all()
    assert session.query(RoleExplainer).filter_by(author_person_id=pid).count() == 0


def test_staff_only_moderation(session, make_member_client, monkeypatch):
    _, a = _author(session)
    eid = _write(a).json()["id"]
    assert a.post(f"/api/staff/explainers/{eid}/publish").status_code == 403
    assert a.post(f"/api/staff/explainers/{eid}/reject").status_code == 403
    staff = _staff(make_member_client, monkeypatch)
    [row] = staff.get("/api/staff/explainers?status=pending").json()
    assert row["author_display_name"] == "Asha Rao" and row["email"] == "auth@example.com"
    assert staff.post("/api/staff/explainers/99999/publish").status_code == 404


def test_delete_own_only(session, make_member_client):
    _, a = _author(session)
    eid = _write(a).json()["id"]
    p2 = make_person(session, _branch(session), "Else")
    session.commit()
    b = attach_account(session, p2, "else@example.com")
    assert b.delete(f"/api/me/explainers/{eid}").status_code == 404
    assert a.delete(f"/api/me/explainers/{eid}").status_code == 204
    assert a.get("/api/me/explainers").json() == []


def test_hidden_role_and_unverified_author(session, make_member_client, monkeypatch, client):
    b = _branch(session)
    cohort(session, b, 5, role="Data Analyst")  # keeps the role visible
    p = Person(
        branch_id=b.id, display_name="Self", batch_year=2022,
        visibility=Visibility.public_campus, origin=PersonOrigin.self_service,
        verified_at=datetime.now(UTC),
    )
    session.add(p)
    session.flush()
    add_job(session, p, "Data Analyst")
    session.commit()
    a = attach_account(session, p, "self@example.com")
    eid = _write(a).json()["id"]
    _publish(session, make_member_client, monkeypatch, eid)
    assert len(role_pathway(session, "CSE", ROLE).explainers) == 1
    p.verified_at = None
    session.commit()
    r = client.get(f"/api/branches/CSE/roles/{ROLE}/pathway")
    assert r.status_code == 200 and r.json()["explainers"] == []


def test_explainer_branch_scoped(session, make_member_client, monkeypatch):
    ece = make_branch(session, "ECE")
    cohort(session, ece, 5, role="Data Analyst")
    cohort(session, _branch(session), 5, role="Data Analyst")
    p = make_person(session, ece, "Ece Author")
    add_job(session, p, "Data Analyst")
    session.commit()
    a = attach_account(session, p, "ece@example.com")
    _publish(session, make_member_client, monkeypatch, _write(a).json()["id"])
    assert role_pathway(session, "CSE", ROLE).explainers == []
    assert len(role_pathway(session, "ECE", ROLE).explainers) == 1


def test_explainer_hidden_when_author_no_longer_holds_role(session, make_member_client, monkeypatch):
    cohort(session, _branch(session), 5, role="Data Analyst")
    p, a = _author(session)
    _publish(session, make_member_client, monkeypatch, _write(a).json()["id"])
    assert len(role_pathway(session, "CSE", ROLE).explainers) == 1
    session.query(Event).filter_by(person_id=p.id).delete()
    session.commit()
    assert role_pathway(session, "CSE", ROLE).explainers == []


def test_suppressed_role_shows_only_public_authors(session, make_member_client, monkeypatch):
    b = _branch(session)
    # three counted people hold the role: below K_MIN, so the pathway is suppressed
    pub, a_pub = _author(session, "pub@example.com", Visibility.public_campus, "Pia Public")
    anon, a_anon = _author(session, "anon@example.com", Visibility.aggregate_only, "Anil Anon")
    add_job(session, make_person(session, b, "Third"), "Data Analyst", "Acme")
    session.commit()
    ids = [_write(c).json()["id"] for c in (a_pub, a_anon)]
    staff = _staff(make_member_client, monkeypatch)
    for eid in ids:
        assert staff.post(f"/api/staff/explainers/{eid}/publish").status_code == 200
    res = role_pathway(session, "CSE", ROLE)
    assert res.suppressed is True
    assert [e.author_label for e in res.explainers] == ["Pia Public"]
    assert "Anil" not in res.model_dump_json() and "A 2022 graduate" not in res.model_dump_json()
