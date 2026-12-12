from datetime import UTC, datetime, timedelta

from sqlalchemy.orm import Session

from app.config import settings
from app.models import (
    Consent,
    ConsentPurpose,
    Event,
    PersonContact,
    Proctor,
    ProctorBlock,
    ProctorMentee,
    StudentUsn,
)
from app.proctor.matching import matched_person
from tests.conftest import attach_account, test_engine
from tests.test_gap_radar import _world as radar_world
from tests.test_gap_radar import cohort_people
from tests.test_pathway_service import make_person

YEAR = datetime.now(UTC).year
TOO_FEW = "Target has too few seniors yet"
NO_LINK = "No student account is linked to this mentee."

NOT_SHARED_KEYS = {
    "mentee_id", "mentee_name", "batch_year", "shared", "display_name", "target_role_name",
    "target_note", "top_gaps", "steps_done", "steps_total", "last_updated", "last_discussed_at",
}


def _world(session):
    """Proctor A (Dr Rao) has 3 mentees; proctor B (Dr Iyer) has 1.

    - Stu (USN ...001, typed): student with a usable target, three roadmap steps.
    - Nopers (USN ...002): on the sheet, no account linked.
    - Quiet (USN ...003, department USN): student with an account who is not sharing.
    - Other (USN ...009): B's mentee, sharing.
    """
    b, stu = radar_world(session)
    a = Proctor(branch_id=b.id, email="rao@example.com", name="Dr Rao")
    bp = Proctor(branch_id=b.id, email="iyer@example.com", name="Dr Iyer")
    session.add_all([a, bp])
    session.flush()
    quiet = make_person(session, b, "Quiet Account", batch_year=YEAR + 1)
    other = make_person(session, b, "Other Account", batch_year=YEAR + 2)
    session.add(PersonContact(person_id=quiet.id, branch_id=b.id, usn="4JN22CD003", email="q@x.com"))
    session.add_all([
        ProctorMentee(proctor_id=a.id, branch_id=b.id, usn="4JN22CD001", mentee_name="Stu Sheet",
                      mentee_batch_year=YEAR + 1),
        ProctorMentee(proctor_id=a.id, branch_id=b.id, usn="4JN22CD002", mentee_name="Nopers Sheet"),
        ProctorMentee(proctor_id=a.id, branch_id=b.id, usn="4JN22CD003", mentee_name="Quiet Sheet",
                      mentee_batch_year=YEAR + 1),
        ProctorMentee(proctor_id=bp.id, branch_id=b.id, usn="4JN22CD009", mentee_name="Other Sheet"),
    ])
    session.commit()
    stu_c = attach_account(session, stu, "stu@example.com")
    assert stu_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD001"}).status_code == 200
    assert stu_c.put("/api/me/path/target", json={"role_key": "software-engineer"}).status_code == 204
    radar = stu_c.get("/api/me/path").json()
    top = radar["top_gaps"][0]
    assert stu_c.post("/api/me/roadmap", json={
        "title": top["name"], "entity_id": _entity_id(session, top), "kind": "course",
    }).status_code == 201
    step2 = stu_c.post("/api/me/roadmap", json={"title": "Read a book"}).json()
    stu_c.post("/api/me/roadmap", json={"title": "Build a thing"})
    stu_c.patch(f"/api/me/roadmap/{step2['id']}", json={"status": "done"})
    attach_account(session, quiet, "quiet@example.com")
    other_c = attach_account(session, other, "other@example.com")
    assert other_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD009"}).status_code == 200
    return {"b": b, "a": a, "bp": bp, "stu": stu, "stu_c": stu_c, "quiet": quiet, "other": other,
            "radar": radar}


def _entity_id(session, gap) -> int:
    from app.models import Entity, EntityKind

    kinds = {"courses": EntityKind.course, "internships": EntityKind.company,
             "skills": EntityKind.skill, "project_domains": EntityKind.project_domain}
    return session.query(Entity).filter_by(kind=kinds[gap["list"]], key=gap["key"]).one().id


def _mentee(session, usn) -> ProctorMentee:
    return session.query(ProctorMentee).filter_by(usn=usn).one()


def _rows(c, **params):
    r = c.get("/api/proctor/mentees", params=params)
    assert r.status_code == 200, r.text
    return {row["mentee_name"]: row for row in r.json()}


def _staff(make_member_client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    return make_member_client("boss@example.com")


def test_non_proctor_gets_404(session, make_member_client, client):
    w = _world(session)
    mid = _mentee(session, "4JN22CD001").id
    for c in (make_member_client("nobody@example.com"), w["stu_c"]):
        assert c.get("/api/proctor/mentees").status_code == 404
        assert c.get(f"/api/proctor/mentees/{mid}").status_code == 404
        assert c.post(f"/api/proctor/mentees/{mid}/discussed").status_code == 404
        assert c.post(f"/api/proctor/mentees/{mid}/not-mine").status_code == 404
    assert client.get("/api/proctor/mentees").status_code == 401


def test_proctor_email_is_normalized(session, make_member_client):
    w = _world(session)
    c = make_member_client("  RAO@Example.com ")
    assert set(_rows(c)) == {"Stu Sheet", "Nopers Sheet", "Quiet Sheet"}
    assert c.get("/api/me").json()["is_proctor"] is True
    assert w["stu_c"].get("/api/me").json()["is_proctor"] is False


def test_proctor_sees_only_own_mentees(session, make_member_client):
    _world(session)
    rao = make_member_client("rao@example.com")
    rows = _rows(rao)
    assert set(rows) == {"Stu Sheet", "Nopers Sheet", "Quiet Sheet"}
    assert "Other" not in rao.get("/api/proctor/mentees").text
    theirs = _mentee(session, "4JN22CD009").id
    assert rao.get(f"/api/proctor/mentees/{theirs}").status_code == 404
    assert rao.post(f"/api/proctor/mentees/{theirs}/discussed").status_code == 404
    assert rao.post(f"/api/proctor/mentees/{theirs}/not-mine").status_code == 404
    assert rao.get("/api/proctor/mentees/999999").status_code == 404
    with Session(test_engine) as other:
        assert other.get(ProctorMentee, theirs).last_discussed_at is None
        assert other.query(ProctorBlock).count() == 0
    iyer = make_member_client("iyer@example.com")
    assert set(_rows(iyer)) == {"Other Sheet"}


def test_non_sharing_rows_reveal_nothing(session, make_member_client):
    _world(session)
    rao = make_member_client("rao@example.com")
    rows = _rows(rao)
    for name, batch in (("Quiet Sheet", YEAR + 1), ("Nopers Sheet", None)):
        row = rows[name]
        assert set(row) == NOT_SHARED_KEYS
        assert row == {
            "mentee_id": _mentee(session, row_usn(name)).id, "mentee_name": name,
            "batch_year": batch, "shared": False, "display_name": None,
            "target_role_name": None, "target_note": None, "top_gaps": None,
            "steps_done": None, "steps_total": None, "last_updated": None,
            "last_discussed_at": None,
        }
        d = rao.get(f"/api/proctor/mentees/{row['mentee_id']}").json()
        assert d == {"row": row, "radar": None, "roadmap": None}
    assert "Quiet Account" not in rao.get("/api/proctor/mentees").text


def row_usn(name):
    return {"Quiet Sheet": "4JN22CD003", "Nopers Sheet": "4JN22CD002", "Stu Sheet": "4JN22CD001"}[name]


def test_sharing_row_and_detail(session, make_member_client):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    row = _rows(rao)["Stu Sheet"]
    assert row["shared"] is True and row["display_name"] == "Stu"
    assert row["batch_year"] == YEAR + 1
    assert row["target_role_name"] == w["radar"]["target_role_name"] and row["target_note"] is None
    assert row["steps_done"] == 1 and row["steps_total"] == 3
    assert row["last_updated"] is not None
    first = w["radar"]["top_gaps"][0]
    assert len(row["top_gaps"]) == 3
    assert all(g["in_roadmap"] is False for g in row["top_gaps"])
    assert (first["list"], first["key"]) not in {(g["list"], g["key"]) for g in row["top_gaps"]}
    d = rao.get(f"/api/proctor/mentees/{row['mentee_id']}").json()
    assert d["row"] == row
    assert d["radar"] == w["stu_c"].get("/api/me/path").json()
    assert d["roadmap"] == w["stu_c"].get("/api/me/roadmap").json()


def test_withdrawn_sharing_hides_on_next_request(session, make_member_client):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    mid = _mentee(session, "4JN22CD001").id
    assert rao.get(f"/api/proctor/mentees/{mid}").json()["radar"] is not None
    assert w["stu_c"].put("/api/me/share", json={"sharing": False}).status_code == 200
    d = rao.get(f"/api/proctor/mentees/{mid}").json()
    assert d["radar"] is None and d["roadmap"] is None and d["row"]["shared"] is False
    assert d["row"]["display_name"] is None and d["row"]["top_gaps"] is None
    assert "Stu\"" not in rao.get("/api/proctor/mentees").text
    assert set(_rows(rao, filter="shared")) == set()


def test_filters(session, make_member_client):
    _world(session)
    rao = make_member_client("rao@example.com")
    assert set(_rows(rao, filter="shared")) == {"Stu Sheet"}
    assert set(_rows(rao, filter="not_shared")) == {"Nopers Sheet", "Quiet Sheet"}
    assert set(_rows(rao, filter="not_discussed_30d")) == {"Stu Sheet", "Nopers Sheet", "Quiet Sheet"}
    _mentee(session, "4JN22CD002").last_discussed_at = datetime.now(UTC) - timedelta(days=31)
    _mentee(session, "4JN22CD003").last_discussed_at = datetime.now(UTC) - timedelta(days=2)
    session.commit()
    assert set(_rows(rao, filter="not_discussed_30d")) == {"Stu Sheet", "Nopers Sheet"}
    assert rao.get("/api/proctor/mentees", params={"filter": "bogus"}).status_code == 422


def test_discussed_is_durable(session, make_member_client):
    _world(session)
    rao = make_member_client("rao@example.com")
    mid = _mentee(session, "4JN22CD003").id
    before = datetime.now(UTC)
    r = rao.post(f"/api/proctor/mentees/{mid}/discussed")
    assert r.status_code == 204
    with Session(test_engine) as other:
        at = other.get(ProctorMentee, mid).last_discussed_at
        assert at is not None and at >= before - timedelta(seconds=5)
    row = _rows(rao)["Quiet Sheet"]
    assert row["last_discussed_at"] is not None and row["shared"] is False
    assert "Quiet Sheet" not in _rows(rao, filter="not_discussed_30d")


def test_not_mine_blocks_and_unmatches(session, make_member_client):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    mid = _mentee(session, "4JN22CD001").id
    assert rao.post(f"/api/proctor/mentees/{mid}/not-mine").status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).filter_by(
            proctor_id=w["a"].id, person_id=w["stu"].id
        ).count() == 1
    d = rao.get(f"/api/proctor/mentees/{mid}").json()
    assert d["row"]["shared"] is False and d["radar"] is None and d["roadmap"] is None
    assert matched_person(session, _mentee(session, "4JN22CD001")) is None
    r = rao.post(f"/api/proctor/mentees/{mid}/not-mine")
    assert r.status_code == 409 and r.json()["detail"] == NO_LINK


def test_not_mine_frees_a_squatted_typed_usn(session, make_member_client):
    """A squatter typed X; the proctor says "Not my mentee"; the real student can now share X."""
    w = _world(session)
    rao = make_member_client("rao@example.com")
    squatter = make_person(session, w["b"], "Squatter Account", batch_year=YEAR + 1)
    real = make_person(session, w["b"], "Real Account", batch_year=YEAR + 1)
    session.add(ProctorMentee(proctor_id=w["a"].id, branch_id=w["b"].id, usn="4JN22CD040",
                              mentee_name="Real Sheet"))
    session.commit()
    sq_c = attach_account(session, squatter, "squat@example.com")
    assert sq_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD040"}).status_code == 200
    real_c = attach_account(session, real, "real@example.com")
    assert real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD040"}).status_code == 409
    mid = _mentee(session, "4JN22CD040").id
    assert rao.post(f"/api/proctor/mentees/{mid}/not-mine").status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).filter_by(
            proctor_id=w["a"].id, person_id=squatter.id
        ).count() == 1
        assert other.query(StudentUsn).filter_by(person_id=squatter.id).count() == 0
    r = real_c.put("/api/me/share", json={"sharing": True, "usn": "4JN22CD040"})
    assert r.status_code == 200 and r.json()["proctor_name"] == "Dr Rao"
    d = rao.get(f"/api/proctor/mentees/{mid}").json()
    assert d["row"]["shared"] is True and d["row"]["display_name"] == "Real Account"


def test_not_mine_keeps_department_contact(session, make_member_client):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    dept = make_person(session, w["b"], "Dept Account", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=dept.id, branch_id=w["b"].id, usn="4JN22CD041", email="d@x.com"))
    session.add(ProctorMentee(proctor_id=w["a"].id, branch_id=w["b"].id, usn="4JN22CD041",
                              mentee_name="Dept Sheet"))
    session.commit()
    dept_c = attach_account(session, dept, "dept@example.com")
    assert dept_c.put("/api/me/share", json={"sharing": True}).status_code == 200
    mid = _mentee(session, "4JN22CD041").id
    assert rao.post(f"/api/proctor/mentees/{mid}/not-mine").status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).filter_by(proctor_id=w["a"].id, person_id=dept.id).count() == 1
        assert other.query(PersonContact).filter_by(person_id=dept.id).count() == 1


def test_block_is_per_proctor(session):
    w = _world(session)
    other_m = _mentee(session, "4JN22CD009")
    session.add(ProctorBlock(proctor_id=w["a"].id, person_id=w["other"].id))
    session.commit()
    assert matched_person(session, other_m).id == w["other"].id
    session.add(ProctorBlock(proctor_id=w["bp"].id, person_id=w["other"].id))
    session.commit()
    assert matched_person(session, other_m) is None


def test_not_mine_without_linked_student_409(session, make_member_client):
    _world(session)
    rao = make_member_client("rao@example.com")
    for usn in ("4JN22CD002", "4JN22CD003"):  # no account / linked but not sharing
        r = rao.post(f"/api/proctor/mentees/{_mentee(session, usn).id}/not-mine")
        assert r.status_code == 409 and r.json()["detail"] == NO_LINK
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).count() == 0


def test_non_student_with_usn_is_not_matched(session, make_member_client):
    w = _world(session)
    alum = make_person(session, w["b"], "Alum Account", batch_year=2019)
    session.add(StudentUsn(person_id=alum.id, branch_id=w["b"].id, usn="4JN22CD002"))
    session.commit()
    c = attach_account(session, alum, "alum@example.com")
    from app.models import Account

    acct = session.query(Account).filter_by(email="alum@example.com").one()
    session.add(Consent(account_id=acct.id, person_id=alum.id,
                        purpose=ConsentPurpose.proctor_sharing))
    session.commit()
    assert matched_person(session, _mentee(session, "4JN22CD002")) is None
    rao = make_member_client("rao@example.com")
    assert _rows(rao)["Nopers Sheet"]["shared"] is False
    assert "Alum" not in rao.get("/api/proctor/mentees").text
    assert c.get("/api/me").json()["is_proctor"] is False


def test_hidden_target_shows_note(session, make_member_client):
    w = _world(session)
    for p in cohort_people(session)[:7]:
        session.query(Event).filter_by(person_id=p.id).delete()
    session.commit()
    rao = make_member_client("rao@example.com")
    row = _rows(rao)["Stu Sheet"]
    assert row["shared"] is True and row["target_note"] == TOO_FEW
    assert row["top_gaps"] == [] and row["target_role_name"] == w["radar"]["target_role_name"]
    d = rao.get(f"/api/proctor/mentees/{row['mentee_id']}")
    assert d.status_code == 200 and d.json()["radar"]["available"] is False


def test_no_target_has_no_note(session, make_member_client):
    _world(session)
    from app.models import StudentTarget

    session.query(StudentTarget).delete()
    session.commit()
    rao = make_member_client("rao@example.com")
    row = _rows(rao)["Stu Sheet"]
    assert row["shared"] is True and row["target_note"] is None
    assert row["target_role_name"] is None and row["top_gaps"] == []


def test_staff_views_equal_proctor_views(session, make_member_client, monkeypatch):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    staff = _staff(make_member_client, monkeypatch)
    procs = staff.get("/api/staff/proctors").json()
    assert sorted(procs, key=lambda p: p["id"]) == [
        {"id": w["a"].id, "name": "Dr Rao", "email": "rao@example.com", "mentees": 3},
        {"id": w["bp"].id, "name": "Dr Iyer", "email": "iyer@example.com", "mentees": 1},
    ]
    def _plain(rows):
        return [{k: v for k, v in r.items() if k != "typed_usn_match"} for r in rows]

    assert _plain(staff.get(f"/api/staff/proctors/{w['a'].id}/view").json()) == \
        rao.get("/api/proctor/mentees").json()
    assert _plain(staff.get(f"/api/staff/proctors/{w['a'].id}/view", params={"filter": "shared"}).json()) == \
        rao.get("/api/proctor/mentees", params={"filter": "shared"}).json()
    for usn in ("4JN22CD001", "4JN22CD002", "4JN22CD003"):
        mid = _mentee(session, usn).id
        assert staff.get(f"/api/staff/proctors/{w['a'].id}/mentees/{mid}").json() == \
            rao.get(f"/api/proctor/mentees/{mid}").json()
    theirs = _mentee(session, "4JN22CD009").id
    assert staff.get(f"/api/staff/proctors/{w['a'].id}/mentees/{theirs}").status_code == 404
    assert staff.get("/api/staff/proctors/999999/view").status_code == 404
    # Staff are not proctors and have no discuss / not-mine routes.
    mid = _mentee(session, "4JN22CD001").id
    assert staff.post(f"/api/proctor/mentees/{mid}/discussed").status_code == 404
    assert staff.post(f"/api/staff/proctors/{w['a'].id}/mentees/{mid}/discussed").status_code in (404, 405)
    assert staff.post(f"/api/staff/proctors/{w['a'].id}/mentees/{mid}/not-mine").status_code in (404, 405)
    with Session(test_engine) as other:
        assert other.get(ProctorMentee, mid).last_discussed_at is None


def test_staff_clears_block(session, make_member_client, monkeypatch):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    mid = _mentee(session, "4JN22CD001").id
    rao.post(f"/api/proctor/mentees/{mid}/not-mine")
    staff = _staff(make_member_client, monkeypatch)
    r = staff.delete(f"/api/staff/proctors/{w['a'].id}/blocks/{w['stu'].id}")
    assert r.status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).count() == 0
    # "Not my mentee" freed Stu's typed USN (ruling P9): once the block is cleared,
    # Stu re-enters it and matches again.
    assert _rows(rao)["Stu Sheet"]["shared"] is False
    assert w["stu_c"].put("/api/me/share", json={"sharing": True, "usn": "4JN22CD001"}).status_code == 200
    assert _rows(rao)["Stu Sheet"]["shared"] is True


def test_member_gets_403_on_staff_routes(session, make_member_client):
    w = _world(session)
    for c in (make_member_client("nobody@example.com"), make_member_client("rao@example.com")):
        mid = _mentee(session, "4JN22CD001").id
        for r in (
            c.get("/api/staff/proctors"),
            c.get(f"/api/staff/proctors/{w['a'].id}/view"),
            c.get(f"/api/staff/proctors/{w['a'].id}/mentees/{mid}"),
            c.delete(f"/api/staff/proctors/{w['a'].id}/blocks/{w['stu'].id}"),
        ):
            assert r.status_code == 403 and r.json() == {"detail": "staff only"}


def test_me_is_proctor_false_for_plain_member(member_client):
    assert member_client.get("/api/me").json()["is_proctor"] is False


def test_department_usn_wins_over_typed_collision(session, make_member_client):
    """B types X first (not sharing); A later gets department USN X, claims and shares."""
    w = _world(session)
    typer = make_person(session, w["b"], "Typer Account", batch_year=YEAR + 1)
    session.add(StudentUsn(person_id=typer.id, branch_id=w["b"].id, usn="4JN22CD002"))
    session.commit()
    attach_account(session, typer, "typer@example.com")
    holder = make_person(session, w["b"], "Holder Account", batch_year=YEAR + 1)
    session.add(PersonContact(person_id=holder.id, branch_id=w["b"].id, usn="4JN22CD002",
                              email="h@x.com"))
    session.commit()
    assert typer.id < holder.id  # lowest-id-wins would wrongly pick the typer
    holder_c = attach_account(session, holder, "holder@example.com")
    assert holder_c.put("/api/me/share", json={"sharing": True}).json()["usn_source"] == "department"
    mentee = _mentee(session, "4JN22CD002")
    assert matched_person(session, mentee).id == holder.id
    rao = make_member_client("rao@example.com")
    row = _rows(rao)["Nopers Sheet"]
    assert row["shared"] is True and row["display_name"] == "Holder Account"
    assert rao.post(f"/api/proctor/mentees/{mentee.id}/not-mine").status_code == 204
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).filter_by(
            proctor_id=w["a"].id, person_id=holder.id
        ).count() == 1
    # Department still wins: blocking the holder never falls back to the typer.
    assert matched_person(session, _mentee(session, "4JN22CD002")) is None
    assert _rows(rao)["Nopers Sheet"]["shared"] is False


def test_typed_usn_still_matches_without_department_holder(session):
    w = _world(session)
    assert matched_person(session, _mentee(session, "4JN22CD001")).id == w["stu"].id


def test_concurrent_not_mine_duplicate_block_is_204(session, make_member_client, monkeypatch):
    w = _world(session)
    rao = make_member_client("rao@example.com")
    mid = _mentee(session, "4JN22CD001").id
    import app.proctor.routes as routes

    real = routes.sharing_person
    # Simulate a racing request: the match was read before the other request's block landed.
    stu = w["stu"]
    monkeypatch.setattr(routes, "sharing_person", lambda s, m: stu)
    with Session(test_engine) as other:
        other.add(ProctorBlock(proctor_id=w["a"].id, person_id=stu.id))
        other.commit()
    assert rao.post(f"/api/proctor/mentees/{mid}/not-mine").status_code == 204
    monkeypatch.setattr(routes, "sharing_person", real)
    with Session(test_engine) as other:
        assert other.query(ProctorBlock).count() == 1


def test_proctor_email_matched_case_insensitively(session, make_member_client):
    w = _world(session)
    w["a"].email = "Rao@Example.COM"
    session.commit()
    c = make_member_client("rao@example.com")
    assert set(_rows(c)) == {"Stu Sheet", "Nopers Sheet", "Quiet Sheet"}
    assert c.get("/api/me").json()["is_proctor"] is True


def test_staff_proctor_routes_scoped_to_cse(session, make_member_client, monkeypatch):
    w = _world(session)
    from tests.test_pathway_service import make_branch

    ece = make_branch(session, "ECE")
    ep = Proctor(branch_id=ece.id, email="ece@example.com", name="Dr ECE")
    session.add(ep)
    session.flush()
    session.add(ProctorMentee(proctor_id=ep.id, branch_id=ece.id, usn="4JN22EC001",
                              mentee_name="Ece Sheet"))
    session.commit()
    eid = session.query(ProctorMentee).filter_by(usn="4JN22EC001").one().id
    staff = _staff(make_member_client, monkeypatch)
    assert {p["id"] for p in staff.get("/api/staff/proctors").json()} == {w["a"].id, w["bp"].id}
    assert staff.get(f"/api/staff/proctors/{ep.id}/view").status_code == 404
    assert staff.get(f"/api/staff/proctors/{ep.id}/mentees/{eid}").status_code == 404
    assert make_member_client("ece@example.com").get("/api/proctor/mentees").status_code == 404


def test_staff_lists_blocks_for_that_proctor_only(session, make_member_client, monkeypatch):
    w = _world(session)
    session.add(ProctorBlock(proctor_id=w["bp"].id, person_id=w["other"].id))
    session.commit()
    rao = make_member_client("rao@example.com")
    assert rao.post(f"/api/proctor/mentees/{_mentee(session, '4JN22CD001').id}/not-mine").status_code == 204
    staff = _staff(make_member_client, monkeypatch)
    r = staff.get(f"/api/staff/proctors/{w['a'].id}/blocks")
    assert r.status_code == 200, r.text
    assert r.json() == [{"person_id": w["stu"].id, "display_name": w["stu"].display_name}]
    assert staff.get(f"/api/staff/proctors/{w['bp'].id}/blocks").json() == [
        {"person_id": w["other"].id, "display_name": w["other"].display_name}
    ]
    # Never a USN or an email.
    assert "4JN22" not in r.text and "@" not in r.text
    staff.delete(f"/api/staff/proctors/{w['a'].id}/blocks/{w['stu'].id}")
    assert staff.get(f"/api/staff/proctors/{w['a'].id}/blocks").json() == []


def test_block_list_is_staff_only_and_cse_scoped(session, make_member_client, monkeypatch):
    w = _world(session)
    from tests.test_pathway_service import make_branch

    for c in (make_member_client("nobody@example.com"), make_member_client("rao@example.com")):
        r = c.get(f"/api/staff/proctors/{w['a'].id}/blocks")
        assert r.status_code == 403 and r.json() == {"detail": "staff only"}
    ece = make_branch(session, "ECE")
    ep = Proctor(branch_id=ece.id, email="ece@example.com", name="Dr ECE")
    session.add(ep)
    session.commit()
    staff = _staff(make_member_client, monkeypatch)
    assert staff.get(f"/api/staff/proctors/{ep.id}/blocks").status_code == 404
    assert staff.get("/api/staff/proctors/999999/blocks").status_code == 404
