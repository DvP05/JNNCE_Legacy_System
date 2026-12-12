from datetime import UTC, date, datetime

from sqlalchemy.orm import Session

from app.config import settings
from app.entities import resolve_entity
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    EntityKind,
    Event,
    EventKind,
    LinkSendMode,
    Person,
    StudentTarget,
    Visibility,
)
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import make_branch, make_person

YEAR = datetime.now(UTC).year
NOT_FOUND = {"detail": "Card not found."}


def _alum(session, name="Asha", batch=None, vis=Visibility.public_campus, job=True, branch=None):
    b = branch or make_branch(session)
    p = make_person(session, b, name, visibility=vis, batch_year=batch or YEAR - 2)
    p.claimed = True
    if job:
        _job(session, p)
    session.commit()
    return p


def _job(session, p, role="Software Engineer", company="Acme", start=date(2022, 7, 1)):
    r = resolve_entity(session, EntityKind.role, role)
    o = resolve_entity(session, EntityKind.company, company)
    session.add(Event(person_id=p.id, kind=EventKind.job, entity_id=r.id,
                      org_entity_id=o.id, start_date=start))
    session.commit()
    return r


def _slug(session, c):
    r = c.get("/api/me/card")
    assert r.status_code == 200, r.text
    return r.json()["card"]["slug"]


def test_job_card(session):
    p = _alum(session)
    c = attach_account(session, p, "asha@example.com")
    me = c.get("/api/me/card").json()
    assert me["eligible"] and me["enabled"] and me["reason"] is None
    card = me["card"]
    assert me["url"] == f"{settings.public_base_url}/card/{card['slug']}"
    assert len(card["slug"]) == 10
    pub = c.get(f"/api/cards/{card['slug']}")
    assert pub.status_code == 200
    assert pub.json() == {
        "display_name": "Asha", "batch_year": YEAR - 2, "branch_short": "CSE (Data Science)",
        "outcome_kind": "job", "role_name": "Software Engineer", "company_name": "Acme",
        "program_name": None, "juniors": None, "slug": card["slug"],
    }
    assert _slug(session, c) == card["slug"]  # stable


def test_higher_study_card_has_no_juniors(session):
    p = _alum(session, job=False)
    prog = resolve_entity(session, EntityKind.program, "MS CS")
    session.add(Event(person_id=p.id, kind=EventKind.higher_study, entity_id=prog.id,
                      start_date=date(2022, 8, 1)))
    session.commit()
    c = attach_account(session, p, "a@example.com")
    slug = _slug(session, c)
    body = c.get(f"/api/cards/{slug}").json()
    assert body["outcome_kind"] == "higher_study" and body["program_name"] == "MS CS"
    assert body["role_name"] is None and body["juniors"] is None


def test_aggregate_only_is_404_publicly_with_reason_in_me(session):
    p = _alum(session, vis=Visibility.aggregate_only)
    c = attach_account(session, p, "a@example.com")
    me = c.get("/api/me/card").json()
    assert me == {"eligible": False, "enabled": True,
                  "reason": "Cards are for alumni who show their profile publicly.",
                  "url": None, "card": None}
    session.refresh(p)
    assert p.card_slug is None


def test_slug_goes_dark_if_visibility_changes(session):
    p = _alum(session)
    c = attach_account(session, p, "a@example.com")
    slug = _slug(session, c)
    p.visibility = Visibility.aggregate_only
    session.commit()
    assert c.get(f"/api/cards/{slug}").status_code == 404


def test_claim_pending_is_404(session):
    p = _alum(session)
    c = attach_account(session, p, "a@example.com")
    slug = _slug(session, c)
    acct = session.query(Account).filter_by(email="a@example.com").one()
    session.add(ClaimRequest(person_id=p.id, account_id=acct.id, send_mode=LinkSendMode.shared,
                             usn_matched=True, email_matched=False, status=ClaimStatus.pending))
    session.commit()
    r = c.get(f"/api/cards/{slug}")
    assert r.status_code == 404 and r.json() == NOT_FOUND
    me = c.get("/api/me/card").json()
    assert not me["eligible"] and me["reason"] == "Cards are for alumni."
    w = c.put("/api/me/card", json={"enabled": False})
    assert w.status_code == 409
    assert w.json()["detail"] == "Your claim is waiting for staff approval."


def test_student_not_eligible(session):
    p = _alum(session, batch=YEAR + 1)
    c = attach_account(session, p, "s@example.com")
    me = c.get("/api/me/card").json()
    assert not me["eligible"] and me["reason"] == "Cards are for alumni." and me["card"] is None
    r = c.put("/api/me/card", json={"enabled": True})
    assert r.status_code == 422 and r.json()["detail"] == "Cards are for alumni."


def test_no_outcome_reason(session):
    p = _alum(session, job=False)
    c = attach_account(session, p, "a@example.com")
    me = c.get("/api/me/card").json()
    assert not me["eligible"]
    assert me["reason"] == "Add your first job or higher studies to your timeline to get a card."


def test_unknown_and_ineligible_slugs_identical(session, client):
    p = _alum(session, vis=Visibility.aggregate_only)
    p.card_slug = "abcdefghij"
    session.commit()
    a = client.get("/api/cards/abcdefghij")
    b = client.get("/api/cards/zzzzzzzzzz")
    assert a.status_code == b.status_code == 404
    assert a.content == b.content and a.json() == NOT_FOUND


def test_turn_off_and_on_issues_new_slug(session):
    p = _alum(session)
    c = attach_account(session, p, "a@example.com")
    old = _slug(session, c)
    off = c.put("/api/me/card", json={"enabled": False})
    assert off.status_code == 200
    assert off.json()["enabled"] is False and off.json()["card"] is None
    assert c.get(f"/api/cards/{old}").status_code == 404
    on = c.put("/api/me/card", json={"enabled": True}).json()
    new = on["card"]["slug"]
    assert on["enabled"] and new != old
    assert c.get(f"/api/cards/{old}").status_code == 404
    assert c.get(f"/api/cards/{new}").status_code == 200
    # enabling while already on keeps the slug
    again = c.put("/api/me/card", json={"enabled": True}).json()
    assert again["card"]["slug"] == new


def _students(session, role, n, batch=None, pending=0):
    b = make_branch_cached(session)
    made = []
    for i in range(n):
        s = make_person(session, b, f"S{i}-{batch}", batch_year=batch or YEAR + 1)
        session.add(StudentTarget(person_id=s.id, role_entity_id=role.id))
        made.append(s)
    session.commit()
    return made


def make_branch_cached(session):
    from app.models import Branch
    return session.query(Branch).filter_by(code="CSE").one()


def test_juniors_only_at_five_current_students(session):
    p = _alum(session)
    role = resolve_entity(session, EntityKind.role, "Software Engineer")
    _students(session, role, 4)
    _students(session, role, 3, batch=YEAR - 1)  # graduated: not counted
    c = attach_account(session, p, "a@example.com")
    slug = _slug(session, c)
    assert c.get(f"/api/cards/{slug}").json()["juniors"] is None
    extra = _students(session, role, 1, batch=YEAR)
    assert c.get(f"/api/cards/{slug}").json()["juniors"] == 5
    # a claim-pending student drops the count back under 5
    acct = Account(email="pend@example.com", person_id=extra[0].id)
    session.add(acct)
    session.flush()
    session.add(ClaimRequest(person_id=extra[0].id, account_id=acct.id,
                             send_mode=LinkSendMode.shared, usn_matched=True,
                             email_matched=False, status=ClaimStatus.pending))
    session.commit()
    assert c.get(f"/api/cards/{slug}").json()["juniors"] is None


def test_other_roles_targets_not_counted(session):
    p = _alum(session)
    other = resolve_entity(session, EntityKind.role, "Data Analyst")
    _students(session, other, 6)
    c = attach_account(session, p, "a@example.com")
    assert c.get(f"/api/cards/{_slug(session, c)}").json()["juniors"] is None


def test_no_email_or_usn_in_response(session):
    p = _alum(session, name="Asha")
    c = attach_account(session, p, "secret-asha@example.com")
    slug = _slug(session, c)
    txt = c.get(f"/api/cards/{slug}").text + c.get("/api/me/card").text
    assert "secret-asha" not in txt and "@" not in txt and "usn" not in txt.lower()


def test_rate_limited(session, client):
    for _ in range(settings.card_per_ip_per_minute):
        assert client.get("/api/cards/nopenopeno").status_code == 404
    r = client.get("/api/cards/nopenopeno")
    assert r.status_code == 429


def test_put_is_durable(session):
    p = _alum(session)
    c = attach_account(session, p, "a@example.com")
    old = _slug(session, c)
    with Session(test_engine) as other:
        assert other.get(Person, p.id).card_slug == old  # GET issuance committed
    c.put("/api/me/card", json={"enabled": False})
    with Session(test_engine) as other:
        q = other.get(Person, p.id)
        assert q.card_enabled is False and q.card_slug is None
    c.put("/api/me/card", json={"enabled": True})
    with Session(test_engine) as other:
        q = other.get(Person, p.id)
        assert q.card_enabled is True and q.card_slug not in (None, old)


def test_me_card_requires_login_and_profile(client):
    assert client.get("/api/me/card").status_code == 401
    assert client.put("/api/me/card", json={"enabled": True}, headers={"Origin": "http://localhost:3000"}).status_code == 401


def test_uncounted_self_service_alumnus_gets_no_card(session):
    from app.models import PersonOrigin

    p = _alum(session)
    p.origin = PersonOrigin.self_service  # not verified, not vouched: not a counted person
    p.card_slug = "abcdefghij"
    session.commit()
    c = attach_account(session, p, "u@example.com")
    me = c.get("/api/me/card").json()
    assert me["eligible"] is False and me["card"] is None
    assert me["reason"] == (
        "Your profile needs to be confirmed by the department before you can get a card."
    )
    r = c.get("/api/cards/abcdefghij")
    assert r.status_code == 404 and r.json() == NOT_FOUND


def test_going_private_then_public_issues_new_slug(session):
    p = _alum(session)
    c = attach_account(session, p, "a@example.com")
    old = _slug(session, c)
    r = c.patch("/api/me/profile", json={"visibility": "aggregate_only"})
    assert r.status_code == 200, r.text
    with Session(test_engine) as other:
        assert other.get(Person, p.id).card_slug is None  # cleared and committed
    r = c.patch("/api/me/profile", json={"visibility": "public_campus", "consent_public_listing": True})
    assert r.status_code == 200, r.text
    new = _slug(session, c)
    assert new != old
    assert c.get(f"/api/cards/{old}").status_code == 404
    assert c.get(f"/api/cards/{new}").status_code == 200


def test_juniors_ignore_other_branches(session):
    from app.models import Branch

    p = _alum(session)
    role = resolve_entity(session, EntityKind.role, "Software Engineer")
    other = Branch(code="ECE", name="Electronics")
    session.add(other)
    session.flush()
    for i in range(5):
        s = make_person(session, other, f"E{i}", batch_year=YEAR + 2)
        session.add(StudentTarget(person_id=s.id, role_entity_id=role.id))
    session.commit()
    c = attach_account(session, p, "a@example.com")
    assert c.get(f"/api/cards/{_slug(session, c)}").json()["juniors"] is None
