import re
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.growth.alumni import current_semester
from app.models import (
    ClaimRequest,
    ClaimStatus,
    Entity,
    LetterStatus,
    LinkSendMode,
    Person,
    TimeCapsuleLetter,
    Visibility,
)
from app.profile.service import CLAIM_WAITING
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import add_job, make_branch, make_person

YEAR = datetime.now(UTC).year
ROLE = "data-analyst"
SIGNED_OUT = "Seniors leave letters for juniors; sign in as a student to read them."
TEASER = "More letters from seniors open in later semesters."
HELD = {"detail": "Write about a role you held."}
LIMIT = {"detail": "You can have 3 letters at a time."}
ORIGIN = {"Origin": "http://localhost:3000"}


def _branch(session):
    from app.models import Branch

    return session.query(Branch).filter_by(code="CSE").one_or_none() or make_branch(session, "CSE")


def _alum(session, email="alum@example.com", name="Asha Rao", vis=Visibility.public_campus,
          role="Data Analyst"):
    p = make_person(session, _branch(session), name, visibility=vis, batch_year=YEAR - 2)
    p.claimed = True
    add_job(session, p, role, "Acme")
    session.commit()
    return p, attach_account(session, p, email)


def _student(session, email="stu@example.com", batch=None, name="Stu Dent"):
    p = make_person(session, _branch(session), name, batch_year=batch or YEAR + 2)
    session.commit()
    return p, attach_account(session, p, email)


def _post(c, sem=3, body="Start the projects early.", role=ROLE):
    return c.post("/api/me/letters", json={"role_key": role, "open_semester": sem, "body": body})


def _publish_all(session):
    for row in session.scalars(select(TimeCapsuleLetter)):
        row.status = LetterStatus.published
    session.commit()


def _staff(make_member_client, monkeypatch):
    monkeypatch.setattr(settings, "admin_emails", ["boss@example.com"])
    return make_member_client("boss@example.com")


def test_roles_and_write(session):
    _, a = _alum(session)
    assert a.get("/api/me/letters/roles").json() == [{"role_key": ROLE, "role_name": "Data Analyst"}]
    r = _post(a, 3, "  Start early.  ")
    assert r.status_code == 201
    out = r.json()
    assert set(out) == {"id", "role_key", "role_name", "open_semester", "body", "status", "created_at"}
    assert out["body"] == "Start early." and out["status"] == "pending"
    assert out["role_name"] == "Data Analyst" and out["open_semester"] == 3
    assert a.get("/api/me/letters").json()[0]["id"] == out["id"]


def test_write_requires_alumnus_and_counted(session):
    _, s = _student(session)
    assert s.get("/api/me/letters/roles").json() == []
    r = _post(s)
    assert r.status_code == 422
    # alumnus whose profile does not count (self-service, unverified, unvouched)
    from app.models import PersonOrigin

    p = make_person(session, _branch(session), "Lone", batch_year=YEAR - 2)
    p.origin = PersonOrigin.self_service
    add_job(session, p, "Data Analyst", "Acme")
    session.commit()
    c = attach_account(session, p, "lone@example.com")
    assert c.get("/api/me/letters/roles").json() == []
    assert _post(c).status_code == 422


def test_claim_pending_gets_409(session):
    p = make_person(session, _branch(session), "Claimant", batch_year=YEAR - 2)
    add_job(session, p, "Data Analyst", "Acme")
    session.commit()
    c = attach_account(session, p, "claim@example.com")
    from app.models import Account

    acct = session.query(Account).filter_by(email="claim@example.com").one()
    session.add(ClaimRequest(person_id=p.id, account_id=acct.id, send_mode=LinkSendMode.shared, usn_matched=True, email_matched=True, status=ClaimStatus.pending))
    session.commit()
    r = _post(c)
    assert r.status_code == 409 and r.json() == {"detail": CLAIM_WAITING}


def test_role_not_held_exact_422(session):
    _, a = _alum(session)
    r = _post(a, role="astronaut")
    assert r.status_code == 422 and r.json() == HELD


def test_fourth_live_letter_422_rejected_dont_count(session, make_member_client, monkeypatch):
    _, a = _alum(session)
    ids = [_post(a, i + 1).json()["id"] for i in range(3)]
    r = _post(a, 4)
    assert r.status_code == 422 and r.json() == LIMIT
    staff = _staff(make_member_client, monkeypatch)
    assert staff.post(f"/api/staff/letters/{ids[0]}/reject").status_code == 204
    assert _post(a, 4).status_code == 201
    assert a.delete(f"/api/me/letters/{ids[1]}").status_code == 204
    assert _post(a, 5).status_code == 201


def test_body_and_semester_limits(session):
    _, a = _alum(session)
    assert _post(a, body="x" * 1200).status_code == 201
    r = _post(a, body="x" * 1201)
    assert r.status_code == 422
    assert _post(a, body="   ").status_code == 422
    assert _post(a, sem=0).status_code == 422
    assert _post(a, sem=9).status_code == 422
    assert _post(a, sem=8).status_code == 201


def test_student_sees_opened_and_teaser(session):
    _, a = _alum(session)
    _, s = _student(session)
    sem = current_semester(YEAR + 2)
    assert sem < 8
    _post(a, sem, "Open now.")
    _post(a, sem + 1, "Later one.")
    _publish_all(session)
    out = s.get(f"/api/roles/{ROLE}/letters").json()
    assert out["note"] is None
    assert [x["body"] for x in out["letters"]] == ["Open now."]
    assert set(out["letters"][0]) == {"id", "open_semester", "body", "byline"}
    assert out["teaser"] == TEASER and not re.search(r"\d", out["teaser"])


def test_no_teaser_when_nothing_locked_and_pending_rejected_hidden(session):
    _, a = _alum(session)
    _, s = _student(session)
    sem = current_semester(YEAR + 2)
    _post(a, sem, "Pending one.")
    _post(a, sem + 1, "Rejected later.")
    rows = list(session.scalars(select(TimeCapsuleLetter).order_by(TimeCapsuleLetter.id)))
    rows[1].status = LetterStatus.rejected
    session.commit()
    out = s.get(f"/api/roles/{ROLE}/letters").json()
    assert out == {"letters": [], "teaser": None, "note": None}


def _fill_cohort(session, n, role="Data Analyst"):
    """n more counted alumni holding the role, so the cohort reaches K_MIN."""
    for i in range(n):
        q = make_person(session, _branch(session), f"Filler {i}", batch_year=YEAR - 3)
        add_job(session, q, role, "Acme")
    session.commit()


def test_bylines(session):
    pub, a = _alum(session, "pub@example.com", "Asha Rao")
    anon, b = _alum(session, "anon@example.com", "Hidden Person", vis=Visibility.aggregate_only)
    _, s = _student(session)
    sem = current_semester(YEAR + 2)
    _fill_cohort(session, 3)  # 5 counted people: not suppressed
    _post(a, sem, "From public.")
    _post(b, sem, "From private.")
    _publish_all(session)
    out = s.get(f"/api/roles/{ROLE}/letters").json()
    by = {x["body"]: x["byline"] for x in out["letters"]}
    assert by["From public."] == f"Asha Rao, Class of {YEAR - 2}"
    assert by["From private."] == f"A CSE (Data Science) senior, Class of {YEAR - 2}"
    assert "Hidden Person" not in str(out)


def test_non_students_get_signed_out_note(session, client):
    _, a = _alum(session)
    _post(a, 1, "Hi.")
    _publish_all(session)
    for reader in (client, a):  # anonymous, alumnus
        out = reader.get(f"/api/roles/{ROLE}/letters").json()
        assert out == {"letters": [], "teaser": None, "note": SIGNED_OUT}


def test_account_without_person_gets_note(session, make_member_client):
    _, a = _alum(session)
    _post(a, 1, "Hi.")
    _publish_all(session)
    m = make_member_client("noperson@example.com")
    assert m.get(f"/api/roles/{ROLE}/letters").json()["note"] == SIGNED_OUT


def test_claim_pending_student_gets_note(session):
    _, a = _alum(session)
    _post(a, 1, "Hi.")
    _publish_all(session)
    sp, s = _student(session)
    from app.models import Account

    acct = session.query(Account).filter_by(email="stu@example.com").one()
    session.add(ClaimRequest(person_id=sp.id, account_id=acct.id, send_mode=LinkSendMode.shared, usn_matched=True, email_matched=True, status=ClaimStatus.pending))
    session.commit()
    assert s.get(f"/api/roles/{ROLE}/letters").json()["note"] == SIGNED_OUT


def test_unknown_role_404(session, client):
    assert client.get("/api/roles/nope/letters").status_code == 404


def test_staff_moderation(session, make_member_client, monkeypatch):
    _, a = _alum(session)
    i1 = _post(a, 1, "one").json()["id"]
    i2 = _post(a, 2, "two").json()["id"]
    member = make_member_client("m@example.com")
    assert member.get("/api/staff/letters").status_code == 403
    assert member.post(f"/api/staff/letters/{i1}/publish").status_code == 403
    staff = _staff(make_member_client, monkeypatch)
    pending = staff.get("/api/staff/letters").json()
    assert [x["id"] for x in pending] == [i1, i2]
    assert pending[0]["author_display_name"] == "Asha Rao" and pending[0]["role_key"] == ROLE
    assert staff.post(f"/api/staff/letters/{i1}/publish").status_code == 204
    assert staff.post(f"/api/staff/letters/{i2}/reject").status_code == 204
    for path in ("publish", "reject"):
        r = staff.post(f"/api/staff/letters/{i1}/{path}")
        assert r.status_code == 409 and r.json() == {"detail": "Already decided."}
    assert staff.post("/api/staff/letters/9999/publish").status_code == 404
    assert [x["id"] for x in staff.get("/api/staff/letters?status=published").json()] == [i1]
    assert [x["id"] for x in staff.get("/api/staff/letters?status=rejected").json()] == [i2]
    with Session(test_engine) as other:  # durable
        rows = {r.id: r for r in other.scalars(select(TimeCapsuleLetter))}
        assert rows[i1].status == LetterStatus.published and rows[i1].decided_by_account_id
        assert rows[i2].status == LetterStatus.rejected


def test_delete_own_only(session, make_member_client):
    _, a = _alum(session, "a@example.com")
    _, b = _alum(session, "b@example.com", "Bee")
    lid = _post(a).json()["id"]
    assert b.delete(f"/api/me/letters/{lid}").status_code == 404
    assert a.delete(f"/api/me/letters/{lid}").status_code == 204
    assert a.delete(f"/api/me/letters/{lid}").status_code == 404
    with Session(test_engine) as other:
        assert other.scalar(select(TimeCapsuleLetter.id)) is None


def test_write_is_durable(session):
    p, a = _alum(session)
    lid = _post(a).json()["id"]
    with Session(test_engine) as other:
        assert other.get(TimeCapsuleLetter, lid).author_person_id == p.id


def test_writes_require_login(client):
    assert client.get("/api/me/letters").status_code == 401
    assert client.post("/api/me/letters", json={}, headers=ORIGIN).status_code == 401


def test_erase_account_removes_letters_and_slug(session):
    p, a = _alum(session)
    _post(a)
    pid = p.id
    assert a.get("/api/me/card").json()["card"]["slug"]
    r = a.request("DELETE", "/api/me", json={"confirm": "alum@example.com"})
    assert r.status_code == 204
    with Session(test_engine) as other:
        assert other.get(Person, pid) is None
        assert other.scalar(select(TimeCapsuleLetter.id)) is None


def test_staff_erase_imported_person_removes_letters(session):
    from app.pilot.erase import erase_imported_person  # noqa: F401
    from app.pilot.erase import erase_path_data

    p, a = _alum(session)
    _post(a)
    erase_path_data(session, p.id)
    session.flush()
    assert session.scalar(select(TimeCapsuleLetter.id)) is None
    assert session.get(Person, p.id).card_slug is None


def test_export_includes_letters_and_card(session):
    p, a = _alum(session)
    _post(a, 2, "mine")
    body = a.get("/api/me/export").json()
    [letter] = body["letters"]
    assert set(letter) == {"role_name", "open_semester", "body", "status", "created_at", "decided_at"}
    assert letter["role_name"] == "Data Analyst" and letter["status"] == "pending"
    assert body["card"] == {"enabled": True, "url": None}  # no slug issued yet
    slug = a.get("/api/me/card").json()["card"]["slug"]
    body = a.get("/api/me/export").json()
    assert body["card"] == {"enabled": True, "url": f"{settings.public_base_url}/card/{slug}"}
    _, s = _student(session)
    assert s.get("/api/me/export").json()["card"] == {"enabled": False, "url": None}


def test_public_card_is_no_store(session, client):
    p, a = _alum(session)
    slug = a.get("/api/me/card").json()["card"]["slug"]
    r = client.get(f"/api/cards/{slug}")
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert "cache-control" not in client.get("/api/cards/zzzzzzzzzz").headers or \
        client.get("/api/cards/zzzzzzzzzz").status_code == 404


def test_below_k_serves_only_public_authors_and_no_teaser_from_others(session):
    _, a = _alum(session, "pub@example.com", "Asha Rao")
    _, b = _alum(session, "anon@example.com", "Hidden Person", vis=Visibility.aggregate_only)
    _, s = _student(session)
    sem = current_semester(YEAR + 2)
    assert sem < 8
    _post(a, sem, "Public open.")
    _post(b, sem, "Private open.")
    _post(b, sem + 1, "Private later.")
    _publish_all(session)
    out = s.get(f"/api/roles/{ROLE}/letters").json()
    assert [x["body"] for x in out["letters"]] == ["Public open."]
    assert out["teaser"] is None  # the only locked letter is a non-public author's
    assert "Private" not in str(out) and "Hidden" not in str(out)
    _post(a, sem + 1, "Public later.")
    _publish_all(session)
    assert s.get(f"/api/roles/{ROLE}/letters").json()["teaser"] == TEASER


def test_at_k_non_public_author_is_served_anonymously(session):
    _, b = _alum(session, "anon@example.com", "Hidden Person", vis=Visibility.aggregate_only)
    _fill_cohort(session, 3)
    _, c = _alum(session, "pub@example.com", "Asha Rao")
    _, s = _student(session)
    _post(b, 1, "Private open.")
    _publish_all(session)
    out = s.get(f"/api/roles/{ROLE}/letters").json()
    assert [x["body"] for x in out["letters"]] == ["Private open."]


def test_hidden_role_is_404_like_the_role_page(session, client):
    # one private person only: below K and nobody public -> the role is hidden
    _, b = _alum(session, "anon@example.com", "Hidden Person", vis=Visibility.aggregate_only)
    _, s = _student(session)
    _post(b, 1, "Secret.")
    _publish_all(session)
    assert client.get(f"/api/branches/CSE/roles/{ROLE}/pathway").status_code == 404
    for reader in (s, client):
        assert reader.get(f"/api/roles/{ROLE}/letters").status_code == 404


def test_non_cse_student_is_not_a_reader(session):
    from app.models import Branch

    _, a = _alum(session)
    _post(a, 1, "Hi.")
    _publish_all(session)
    other = Branch(code="ECE", name="Electronics")
    session.add(other)
    session.flush()
    sp = make_person(session, other, "Ece Stu", batch_year=YEAR + 2)
    session.commit()
    s = attach_account(session, sp, "ece@example.com")
    assert s.get(f"/api/roles/{ROLE}/letters").json() == {
        "letters": [], "teaser": None, "note": SIGNED_OUT
    }
