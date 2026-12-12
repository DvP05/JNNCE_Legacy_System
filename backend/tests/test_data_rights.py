from sqlalchemy import func

from app.models import Account, Consent, Event, LoginToken, Person
from app.pathway.service import role_pathway
from tests.test_pathway_service import add_job, make_branch, make_person
from tests.test_profile import BODY


def _profile(client, session):
    make_branch(session)
    session.commit()
    assert client.post("/api/me/profile", json=BODY).status_code == 201


def test_export_contains_everything(member_client, make_member_client, session):
    _profile(member_client, session)
    for name in ("DBMS", "OS"):
        assert member_client.post("/api/me/events", json={"kind": "course", "name": name}).status_code == 201
    other = make_member_client("other@example.com")
    assert other.post("/api/me/profile", json={**BODY, "display_name": "Zed Other"}).status_code == 201
    assert other.post("/api/me/events", json={"kind": "course", "name": "Compilers"}).status_code == 201

    r = member_client.get("/api/me/export")
    assert r.status_code == 200
    assert r.headers["content-disposition"] == 'attachment; filename="legacy-export.json"'
    body = r.json()
    assert set(body) == {"account", "person", "events", "consents", "explainers", "vouches_given", "vouches_received", "target", "roadmap", "usn_linked", "letters", "card"}
    assert body["account"]["email"] == "member@example.com"
    assert set(body["account"]) == {"email", "role", "created_at", "last_login_at", "adult_attested_at"}
    assert body["account"]["adult_attested_at"] is not None
    assert body["account"]["last_login_at"] is not None
    assert body["person"]["display_name"] == "Asha Rao"
    assert len(body["events"]) == 2
    assert len(body["consents"]) >= 1
    assert set(body["consents"][0]) == {"purpose", "policy_version", "granted_at", "withdrawn_at"}
    text = r.text
    assert "other@example.com" not in text and "Zed Other" not in text and "Compilers" not in text


def test_delete_requires_matching_confirm(member_client, session):
    _profile(member_client, session)
    r = member_client.request("DELETE", "/api/me", json={"confirm": "wrong@example.com"})
    assert r.status_code == 422
    assert r.json() == {"detail": "confirmation does not match your email"}
    assert member_client.get("/api/me").status_code == 200


def test_delete_erases_person_and_events(member_client, make_member_client, session):
    branch = make_branch(session)
    for i in range(4):
        add_job(session, make_person(session, branch, f"Peer {i}"), role="Data Analyst", company="Acme")
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    # staff-verified, so this self-service member counts toward the cohort (RB1)
    session.query(Person).filter_by(display_name="Asha Rao").one().verified_at = func.now()
    session.commit()
    r = member_client.post(
        "/api/me/events", json={"kind": "job", "name": "Data Analyst", "org_name": "Acme"}
    )
    assert r.status_code == 201
    assert role_pathway(session, "CSE", "data-analyst").cohort_size == 5

    d = member_client.request("DELETE", "/api/me", json={"confirm": "  Member@Example.com "})
    assert d.status_code == 204
    assert "legacy_session" in d.headers.get("set-cookie", "")

    session.expire_all()
    assert session.query(Account).filter_by(email="member@example.com").count() == 0
    assert session.query(Person).filter_by(display_name="Asha Rao").count() == 0
    assert session.query(Event).count() == 4
    assert session.query(LoginToken).filter_by(email="member@example.com").count() == 0
    assert member_client.get("/api/me").status_code == 401
    assert role_pathway(session, "CSE", "data-analyst").cohort_size is None


def test_delete_keeps_withdrawn_consents(member_client, session):
    _profile(member_client, session)
    assert member_client.request("DELETE", "/api/me", json={"confirm": "member@example.com"}).status_code == 204
    session.expire_all()
    rows = session.query(Consent).all()
    assert len(rows) == 2
    for c in rows:
        assert c.withdrawn_at is not None
        assert c.person_id is None and c.account_id is None
        assert c.policy_version and c.granted_at


def test_export_includes_explainers_and_vouches(member_client, make_member_client, session):
    from app.models import Entity, EntityKind, RoleExplainer, Vouch

    _profile(member_client, session)
    me = session.query(Person).filter_by(display_name="Asha Rao").one()
    other = make_member_client("voucher@example.com")
    assert other.post("/api/me/profile", json={**BODY, "display_name": "Zed Voucher"}).status_code == 201
    zed = session.query(Person).filter_by(display_name="Zed Voucher").one()
    role = Entity(kind=EntityKind.role, key="data-analyst", name="Data Analyst")
    session.add(role)
    session.flush()
    session.add_all([
        RoleExplainer(author_person_id=me.id, role_entity_id=role.id, body="my day " * 20),
        Vouch(voucher_person_id=zed.id, vouchee_person_id=me.id),
        Vouch(voucher_person_id=me.id, vouchee_person_id=zed.id),
    ])
    session.commit()
    body = member_client.get("/api/me/export").json()
    [ex] = body["explainers"]
    assert set(ex) == {"role_name", "body", "status", "created_at", "decided_at"}
    assert ex["role_name"] == "Data Analyst" and ex["status"] == "pending"
    [g] = body["vouches_given"]
    assert set(g) == {"vouchee_display_name", "created_at", "withdrawn_at"}
    assert g["vouchee_display_name"] == "Zed Voucher"
    [rcv] = body["vouches_received"]
    assert set(rcv) == {"created_at", "withdrawn_at"}
    assert "voucher@example.com" not in str(body["vouches_received"])
