from sqlalchemy import func

from app.models import Entity, Event, EventSkill, Person, Verification
from app.twins.schemas import TwinQuery
from app.twins.service import path_twins
from tests.test_pathway_service import add_job, make_branch, make_person
from tests.test_profile import BODY


def _profile(client, session):
    make_branch(session)
    session.commit()
    assert client.post("/api/me/profile", json=BODY).status_code == 201


def test_no_profile_409(member_client):
    r = member_client.post("/api/me/events", json={"kind": "course", "name": "DBMS"})
    assert r.status_code == 409 and r.json() == {"detail": "create your profile first"}
    assert member_client.get("/api/me/events").status_code == 409


def test_add_course_creates_entity_once(member_client, session):
    _profile(member_client, session)
    for _ in range(2):
        r = member_client.post(
            "/api/me/events", json={"kind": "course", "name": "Machine Learning", "semester": 5}
        )
        assert r.status_code == 201
    assert len(member_client.get("/api/me/events").json()) == 2
    assert session.query(Entity).filter_by(kind="course").count() == 1


def test_internship_sets_entity_and_org_company(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events",
        json={"kind": "internship", "name": "SDE Intern", "org_name": "Acme Corp", "semester": 6},
    )
    assert r.status_code == 201
    out = r.json()
    assert out["org_name"] == "Acme Corp" and out["name"] == "SDE Intern"
    ev = session.get(Event, out["id"])
    assert ev.entity_id == ev.org_entity_id
    assert session.get(Entity, ev.entity_id).kind == "company"
    assert ev.title == "SDE Intern"


def test_job_with_channel_ok_and_channel_on_course_422(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events",
        json={"kind": "job", "name": "Data Analyst", "org_name": "Acme", "channel": "ppo"},
    )
    assert r.status_code == 201 and r.json()["channel"] == "ppo"
    ev = session.get(Event, r.json()["id"])
    assert session.get(Entity, ev.entity_id).kind == "role"
    assert session.get(Entity, ev.org_entity_id).kind == "company"
    bad = member_client.post(
        "/api/me/events", json={"kind": "course", "name": "X", "channel": "ppo"}
    )
    assert bad.status_code == 422


def test_outcome_with_semester_422(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events",
        json={"kind": "job", "name": "Dev", "org_name": "Acme", "semester": 8},
    )
    assert r.status_code == 422
    r = member_client.post(
        "/api/me/events", json={"kind": "higher_study", "name": "MS CS", "semester": 8}
    )
    assert r.status_code == 422


def test_other_outcome_requires_title(member_client, session):
    _profile(member_client, session)
    assert member_client.post("/api/me/events", json={"kind": "other_outcome"}).status_code == 422
    r = member_client.post(
        "/api/me/events", json={"kind": "other_outcome", "title": "Started a bakery"}
    )
    assert r.status_code == 201
    assert r.json()["name"] is None and r.json()["title"] == "Started a bakery"
    assert session.get(Event, r.json()["id"]).entity_id is None


def test_date_order_422(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events",
        json={"kind": "course", "name": "X", "start_date": "2024-02-01", "end_date": "2024-01-01"},
    )
    assert r.status_code == 422


def test_edit_resets_verification(member_client, session):
    _profile(member_client, session)
    eid = member_client.post(
        "/api/me/events", json={"kind": "honor", "name": "Rank Holder"}
    ).json()["id"]
    session.get(Event, eid).verification = Verification.staff_verified
    session.commit()
    r = member_client.patch(
        f"/api/me/events/{eid}", json={"kind": "honor", "name": "Gold Medal"}
    )
    assert r.status_code == 200
    assert r.json()["verification"] == "self_reported" and r.json()["name"] == "Gold Medal"
    session.expire_all()
    assert session.get(Event, eid).verification == Verification.self_reported


def test_delete_event(member_client, session):
    _profile(member_client, session)
    eid = member_client.post(
        "/api/me/events",
        json={"kind": "project", "name": "Web", "skills": ["Python"]},
    ).json()["id"]
    assert member_client.delete(f"/api/me/events/{eid}").status_code == 204
    assert member_client.get("/api/me/events").json() == []
    assert session.query(EventSkill).count() == 0


def test_cannot_touch_other_accounts_event(member_client, make_member_client, session):
    _profile(member_client, session)
    eid = member_client.post(
        "/api/me/events", json={"kind": "course", "name": "DBMS", "semester": 3}
    ).json()["id"]
    other = make_member_client("other@example.com")
    other.post("/api/me/profile", json={**BODY, "display_name": "Other Person"})
    body = {"kind": "course", "name": "Hacked"}
    r = other.patch(f"/api/me/events/{eid}", json=body)
    assert r.status_code == 404 and r.json() == {"detail": "event not found"}
    assert other.delete(f"/api/me/events/{eid}").status_code == 404
    assert other.patch("/api/me/events/99999", json=body).status_code == 404
    session.expire_all()
    ev = session.get(Event, eid)
    assert session.get(Entity, ev.entity_id).name == "DBMS"


def test_skills_attached_to_project(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events",
        json={
            "kind": "project",
            "name": "Web Development",
            "skills": ["Python", "react", "python", "SQL"],
        },
    )
    assert r.status_code == 201
    assert r.json()["skills"] == sorted(["Python", "react", "SQL"])
    assert session.query(EventSkill).count() == 3
    eid = r.json()["id"]
    p = member_client.patch(
        f"/api/me/events/{eid}",
        json={"kind": "project", "name": "Web Development", "skills": ["Go"]},
    )
    assert p.json()["skills"] == ["Go"]
    assert session.query(EventSkill).count() == 1


def test_list_order(member_client, session):
    _profile(member_client, session)
    for body in (
        {"kind": "honor", "name": "H"},
        {"kind": "course", "name": "B", "semester": 5},
        {"kind": "course", "name": "A", "semester": 2},
    ):
        member_client.post("/api/me/events", json=body)
    assert [e["name"] for e in member_client.get("/api/me/events").json()] == ["A", "B", "H"]


def test_user_event_feeds_twins(member_client, session):
    b = make_branch(session)
    for i in range(4):
        add_job(session, make_person(session, b, f"Other {i}"), role="Data Analyst")
    session.commit()
    assert member_client.post("/api/me/profile", json=BODY).status_code == 201
    # staff-verified, so this self-service member counts (RB1)
    session.query(Person).filter_by(display_name=BODY["display_name"]).one().verified_at = func.now()
    session.commit()
    member_client.post(
        "/api/me/events", json={"kind": "course", "name": "Machine Learning", "semester": 4}
    )
    member_client.post(
        "/api/me/events", json={"kind": "job", "name": "Data Analyst", "org_name": "Acme"}
    )
    t = path_twins(
        session, TwinQuery(branch_code="CSE", semester=5, items=["Machine Learning"])
    )
    assert BODY["display_name"] in [x.label for x in t.twins]


def test_punctuation_only_name_422(member_client, session):
    _profile(member_client, session)
    for bad in ("!!!", "---", "  ...  "):
        r = member_client.post("/api/me/events", json={"kind": "course", "name": bad})
        assert r.status_code == 422


def test_punctuation_only_org_422(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events", json={"kind": "job", "name": "Dev", "org_name": "!!!"}
    )
    assert r.status_code == 422


def test_punctuation_only_skill_422(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events", json={"kind": "project", "name": "Web", "skills": ["Python", "..."]}
    )
    assert r.status_code == 422


def test_irrelevant_fields_rejected(member_client, session):
    _profile(member_client, session)
    r = member_client.post(
        "/api/me/events", json={"kind": "course", "name": "X", "org_name": "Acme"}
    )
    assert r.status_code == 422
    r = member_client.post(
        "/api/me/events", json={"kind": "other_outcome", "title": "T", "name": "X"}
    )
    assert r.status_code == 422
