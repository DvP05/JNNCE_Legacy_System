from sqlalchemy import func

from app.models import Branch, Consent, ConsentPurpose, Person, Visibility
from app.pathway.service import role_pathway
from app.twins.schemas import TwinQuery
from app.twins.service import path_twins
from tests.test_pathway_service import add_course, add_job, make_branch, make_person

BODY = {
    "display_name": "Asha Rao",
    "batch_year": 2022,
    "branch_code": "CSE",
    "visibility": "public_campus",
    "consent_profile_storage": True,
    "confirm_adult": True,
    "consent_public_listing": True,
}


def _branch(session):
    return make_branch(session)


def test_create_profile_records_consents(member_client, session):
    _branch(session)
    session.commit()
    r = member_client.post("/api/me/profile", json=BODY)
    assert r.status_code == 201
    out = r.json()
    assert out["display_name"] == "Asha Rao" and out["branch_code"] == "CSE"
    rows = session.query(Consent).all()
    assert {c.purpose for c in rows} == {
        ConsentPurpose.profile_storage,
        ConsentPurpose.public_campus_listing,
    }
    assert all(c.policy_version == "2026-11-v1" for c in rows)
    assert all(c.person_id == out["id"] and c.account_id is not None for c in rows)
    assert session.get(Person, out["id"]).claimed is True
    assert member_client.get("/api/me").json()["person"]["id"] == out["id"]
    listed = member_client.get("/api/me/consents").json()
    assert len(listed) == 2
    assert set(listed[0]) == {"purpose", "policy_version", "granted_at", "withdrawn_at"}


def test_public_without_consent_422(member_client, session):
    _branch(session)
    session.commit()
    r = member_client.post("/api/me/profile", json={**BODY, "consent_public_listing": False})
    assert r.status_code == 422
    assert session.query(Person).count() == 0


def test_unknown_branch_422(member_client, session):
    r = member_client.post("/api/me/profile", json={**BODY, "branch_code": "ZZZ"})
    assert r.status_code == 422
    assert r.json() == {"detail": "unknown branch"}


def test_second_profile_409(member_client, session):
    _branch(session)
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    assert member_client.post("/api/me/profile", json=BODY).status_code == 409


def test_patch_rules(member_client, session):
    _branch(session)
    session.commit()
    member_client.post(
        "/api/me/profile",
        json={**BODY, "visibility": "aggregate_only", "consent_public_listing": False},
    )
    r = member_client.patch("/api/me/profile", json={"visibility": "public_campus"})
    assert r.status_code == 422
    assert member_client.patch("/api/me/profile", json={"display_name": " A "}).status_code == 422
    r = member_client.patch(
        "/api/me/profile", json={"visibility": "public_campus", "consent_public_listing": True}
    )
    assert r.status_code == 200 and r.json()["visibility"] == "public_campus"
    # re-grant while active: no duplicate
    member_client.patch(
        "/api/me/profile", json={"visibility": "public_campus", "consent_public_listing": True}
    )
    n = session.query(Consent).filter_by(purpose=ConsentPurpose.public_campus_listing).count()
    assert n == 1
    r = member_client.patch("/api/me/profile", json={"display_name": "  New Name  "})
    assert r.json()["display_name"] == "New Name"


def test_downgrade_withdraws_listing_consent_and_hides_name(member_client, session):
    b = _branch(session)
    for i in range(4):
        add_job(session, make_person(session, b, f"Other {i}"), role="Data Analyst")
    session.commit()
    pid = member_client.post(
        "/api/me/profile", json={**BODY, "display_name": "Zed Visible"}
    ).json()["id"]
    session.get(Person, pid).verified_at = func.now()  # counts (RB1); intent: visibility only
    add_job(session, session.get(Person, pid), role="Data Analyst")
    add_course(session, session.get(Person, pid), "DBMS")
    session.commit()

    def names():
        r = role_pathway(session, "CSE", "data-analyst")
        t = path_twins(session, TwinQuery(branch_code="CSE", semester=4, items=["DBMS"]))
        return r, [x.label for x in t.twins]

    r, twin_names = names()
    assert "Zed Visible" in [s.display_name for s in r.seniors]
    assert "Zed Visible" in twin_names

    resp = member_client.patch("/api/me/profile", json={"visibility": "aggregate_only"})
    assert resp.status_code == 200
    session.expire_all()
    c = session.query(Consent).filter_by(purpose=ConsentPurpose.public_campus_listing).one()
    assert c.withdrawn_at is not None
    r, twin_names = names()
    assert "Zed Visible" not in [s.display_name for s in r.seniors]
    assert "Zed Visible" not in twin_names
    assert r.cohort_size == 5


def test_profile_endpoints_require_login(client):
    h = {"Origin": "http://localhost:3000"}
    assert client.post("/api/me/profile", json=BODY, headers=h).status_code == 401
    assert client.patch("/api/me/profile", json={}, headers=h).status_code == 401
    assert client.get("/api/me/consents").status_code == 401


def test_confirm_adult_required(member_client, session):
    _branch(session)
    session.commit()
    body = {k: v for k, v in BODY.items() if k != "confirm_adult"}
    assert member_client.post("/api/me/profile", json=body).status_code == 422
    assert member_client.post("/api/me/profile", json={**BODY, "confirm_adult": False}).status_code == 422
    assert session.query(Person).count() == 0


def test_create_sets_adult_attested_at(member_client, session):
    from app.models import Account

    _branch(session)
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    session.expire_all()
    acc = session.query(Account).one()
    assert acc.adult_attested_at is not None


def test_concurrent_create_second_is_409(member_client, session):
    _branch(session)
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    assert member_client.post("/api/me/profile", json=BODY).status_code == 409
    assert session.query(Person).count() == 1
