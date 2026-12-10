from datetime import UTC, datetime

from sqlalchemy.orm import Session

from app.entities import resolve_entity
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    EntityKind,
    LinkSendMode,
    RoadmapStep,
)
from app.path.roadmap import last_path_update
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import make_branch, make_person

YEAR = datetime.now(UTC).year


def _stu(session, email="stu@example.com", name="Stu"):
    b = session.query(__import__("app.models", fromlist=["Branch"]).Branch).first() or make_branch(session)
    p = make_person(session, b, name, batch_year=YEAR + 1)
    session.commit()
    return p, attach_account(session, p, email)


def test_create_list_update_move_delete(session):
    p, c = _stu(session)
    ids = []
    for t in ("  One ", "Two", "Three"):
        r = c.post("/api/me/roadmap", json={"title": t})
        assert r.status_code == 201
        ids.append(r.json()["id"])
    assert c.post("/api/me/roadmap", json={"title": "   "}).status_code == 422
    assert [s["title"] for s in c.get("/api/me/roadmap").json()] == ["One", "Two", "Three"]
    r = c.post(f"/api/me/roadmap/{ids[2]}/move", json={"direction": "up"})
    assert [s["title"] for s in r.json()] == ["One", "Three", "Two"]
    r = c.post(f"/api/me/roadmap/{ids[0]}/move", json={"direction": "up"})
    assert [s["title"] for s in r.json()] == ["One", "Three", "Two"]
    r = c.patch(f"/api/me/roadmap/{ids[0]}", json={"title": "Uno", "note": "n", "status": "doing"})
    assert r.status_code == 200 and r.json()["title"] == "Uno" and r.json()["done_at"] is None
    assert c.patch(f"/api/me/roadmap/{ids[0]}", json={"status": "bogus"}).status_code == 422
    assert c.delete(f"/api/me/roadmap/{ids[1]}").status_code == 204
    assert len(c.get("/api/me/roadmap").json()) == 2


def test_done_sets_done_at_and_reopen_clears(session):
    p, c = _stu(session)
    sid = c.post("/api/me/roadmap", json={"title": "A"}).json()["id"]
    r = c.patch(f"/api/me/roadmap/{sid}", json={"status": "done"})
    assert r.json()["status"] == "done" and r.json()["done_at"] is not None
    r = c.patch(f"/api/me/roadmap/{sid}", json={"status": "planned"})
    assert r.json()["done_at"] is None


def test_cap_and_duplicate_entity(session):
    p, c = _stu(session)
    ent = resolve_entity(session, EntityKind.course, "Compilers")
    session.commit()
    assert c.post("/api/me/roadmap", json={"title": "C", "entity_id": ent.id}).status_code == 201
    r = c.post("/api/me/roadmap", json={"title": "C2", "entity_id": ent.id})
    assert r.status_code == 409 and r.json()["detail"] == "Already in your roadmap."
    for i in range(29):
        assert c.post("/api/me/roadmap", json={"title": f"s{i}"}).status_code == 201
    r = c.post("/api/me/roadmap", json={"title": "too many"})
    assert r.status_code == 422 and r.json()["detail"] == "Your roadmap can hold 30 steps."


def test_other_users_step_is_404(session):
    p, c = _stu(session)
    p2, c2 = _stu(session, "two@example.com", "Two")
    sid = c.post("/api/me/roadmap", json={"title": "mine"}).json()["id"]
    assert c2.patch(f"/api/me/roadmap/{sid}", json={"title": "x"}).status_code == 404
    assert c2.post(f"/api/me/roadmap/{sid}/move", json={"direction": "down"}).status_code == 404
    assert c2.delete(f"/api/me/roadmap/{sid}").status_code == 404
    assert c2.get("/api/me/roadmap").json() == []


def test_pending_claimant_409_but_can_read(session):
    p, c = _stu(session)
    acct = session.query(Account).filter_by(email="stu@example.com").one()
    session.add(
        ClaimRequest(
            person_id=p.id, account_id=acct.id, send_mode=LinkSendMode.shared,
            usn_matched=False, email_matched=False, status=ClaimStatus.pending,
        )
    )
    session.commit()
    assert c.get("/api/me/roadmap").status_code == 200
    r = c.post("/api/me/roadmap", json={"title": "x"})
    assert r.status_code == 409 and r.json()["detail"] == "Your claim is waiting for staff approval."


def test_writes_are_durable_and_bump_last_update(session):
    p, c = _stu(session)
    assert last_path_update(session, p.id) is None
    sid = c.post("/api/me/roadmap", json={"title": "A"}).json()["id"]
    seen = []
    with Session(test_engine) as other:
        assert other.get(RoadmapStep, sid) is not None
        seen.append(last_path_update(other, p.id))
    c.patch(f"/api/me/roadmap/{sid}", json={"note": "later"})
    c.post("/api/me/roadmap", json={"title": "B"})
    with Session(test_engine) as other:
        seen.append(last_path_update(other, p.id))
        assert other.get(RoadmapStep, sid).note == "later"
    assert seen[0] is not None and seen[1] > seen[0]
    c.post(f"/api/me/roadmap/{sid}/move", json={"direction": "down"})
    with Session(test_engine) as other:
        assert last_path_update(other, p.id) > seen[1]
    c.delete(f"/api/me/roadmap/{sid}")
    with Session(test_engine) as other:
        assert other.get(RoadmapStep, sid) is None
