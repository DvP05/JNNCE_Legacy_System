from datetime import UTC, datetime

import pytest
from sqlalchemy.orm import Session

from app.entities import resolve_entity
from app.models import (
    Account,
    ClaimRequest,
    ClaimStatus,
    Entity,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    LinkSendMode,
    RoadmapStep,
    StudentTarget,
)
from app.path.gap_radar import gap_radar, set_target, usable_target_roles
from app.path.students import PathError
from app.pathway.service import role_pathway
from tests.conftest import attach_account, test_engine
from tests.test_pathway_service import (
    add_course,
    add_internship,
    cohort,
    make_branch,
    make_person,
)

NOTICE = "Fewer than 5 seniors have reached this role yet — pick a broader role or check back later."
YEAR = datetime.now(UTC).year


def _world(session):
    """A 10-senior SE cohort: course X (10), Y (8), Z (6); internship TCS (7); skill Python (5)."""
    b = make_branch(session)
    people = cohort(session, b, 10, company="Infosys")
    for i, p in enumerate(people):
        add_course(session, p, "Alpha Course")
        if i < 8:
            add_course(session, p, "Beta Course")
        if i < 6:
            add_course(session, p, "Gamma Course")
        if i < 7:
            add_internship(session, p, "TCS")
    py = resolve_entity(session, EntityKind.skill, "Python")
    dom = resolve_entity(session, EntityKind.project_domain, "Web")
    for p in people[:5]:
        ev = Event(person_id=p.id, kind=EventKind.project, entity_id=dom.id)
        session.add(ev)
        session.flush()
        session.add(EventSkill(event_id=ev.id, entity_id=py.id))
    session.flush()
    student = make_person(session, b, "Stu", batch_year=YEAR + 1)
    session.commit()
    return b, student


def _items(r):
    return {(i.list, i.key): i for i in r.items}


def test_gap_radar_matches_role_page_rows(session):
    b, stu = _world(session)
    set_target(session, stu, "software-engineer")
    r = gap_radar(session, stu)
    page = role_pathway(session, "CSE", "software-engineer")
    expected = {
        (name, row.key): (row.people, row.share)
        for name in ("courses", "internships", "skills", "project_domains")
        for row in getattr(page, name)
    }
    got = {(i.list, i.key): (i.people, i.share) for i in r.items}
    assert got == expected and len(r.items) == len(expected) > 0
    assert r.available and r.cohort_size == page.cohort_size
    assert r.target_role_key == "software-engineer"


def test_has_marks_students_own_items(session):
    b, stu = _world(session)
    add_course(session, stu, "Alpha Course")
    add_internship(session, stu, "TCS")
    session.commit()
    set_target(session, stu, "software-engineer")
    r = gap_radar(session, stu)
    it = _items(r)
    assert it[("courses", "alpha-course")].has
    assert it[("internships", "tcs")].has
    assert not it[("courses", "beta-course")].has
    assert all(not g.has for g in r.gaps)
    assert ("courses", "alpha-course") not in {(g.list, g.key) for g in r.gaps}


def test_gaps_sorted_by_share_then_name(session):
    b, stu = _world(session)
    set_target(session, stu, "software-engineer")
    r = gap_radar(session, stu)
    keys = [(-g.share, g.name) for g in r.gaps]
    assert keys == sorted(keys) and len(r.gaps) == len(r.items)


def test_top_gaps_skip_items_in_roadmap(session):
    b, stu = _world(session)
    set_target(session, stu, "software-engineer")
    first = gap_radar(session, stu)
    assert len(first.top_gaps) == 3 and first.top_gaps == first.gaps[:3]
    ent = session.query(Entity).filter_by(kind=EntityKind.course, key=first.top_gaps[0].key).one()
    session.add(RoadmapStep(person_id=stu.id, title="Do it", entity_id=ent.id, position=0))
    session.commit()
    r = gap_radar(session, stu)
    assert first.top_gaps[0].key not in {g.key for g in r.top_gaps if g.list == first.top_gaps[0].list}
    assert len(r.top_gaps) == 3
    flagged = [i for i in r.items if i.in_roadmap]
    assert [(i.list, i.key) for i in flagged] == [(first.top_gaps[0].list, first.top_gaps[0].key)]
    assert r.top_gaps == [g for g in r.gaps if not g.in_roadmap][:3]


def test_hidden_or_suppressed_target_gives_notice(session):
    b, stu = _world(session)
    set_target(session, stu, "software-engineer")
    # Shrink the cohort below K_MIN after the target is chosen (e.g. an erasure).
    for p in cohort_people(session)[:7]:
        session.query(Event).filter_by(person_id=p.id).delete()
    session.commit()
    r = gap_radar(session, stu)
    assert r.available is False and r.notice == NOTICE
    assert r.items == [] and r.gaps == [] and r.top_gaps == []
    assert r.target_role_key == "software-engineer"


def cohort_people(session):
    from app.models import Person

    return session.query(Person).filter(Person.batch_year < YEAR).order_by(Person.id).all()


def test_no_target_is_unavailable_without_notice(session):
    b, stu = _world(session)
    r = gap_radar(session, stu)
    assert r.available is False and r.notice is None and r.target_role_key is None


def test_target_must_be_usable_role(session):
    b, stu = _world(session)
    with pytest.raises(PathError) as e:
        set_target(session, stu, "no-such-role")
    assert e.value.status == 422 and e.value.detail == "Pick a role from the list."
    assert [r.key for r in usable_target_roles(session)] == ["software-engineer"]


def test_non_student_403_and_pending_cannot_set_target(session):
    b, stu = _world(session)
    old = make_person(session, b, "Old", batch_year=2019)
    pend = make_person(session, b, "Pend", batch_year=YEAR + 1)
    session.commit()
    c_old = attach_account(session, old, "old@example.com")
    for url in ("/api/me/path", "/api/me/path/roles"):
        r = c_old.get(url)
        assert r.status_code == 403 and r.json()["detail"] == "My path is for current students."
    assert c_old.put("/api/me/path/target", json={"role_key": "software-engineer"}).status_code == 403

    c = attach_account(session, pend, "pend@example.com")
    acct = session.query(Account).filter_by(email="pend@example.com").one()
    session.add(
        ClaimRequest(
            person_id=pend.id, account_id=acct.id, send_mode=LinkSendMode.shared,
            usn_matched=False, email_matched=False, status=ClaimStatus.pending,
        )
    )
    session.commit()
    assert c.get("/api/me/path").status_code == 200
    r = c.put("/api/me/path/target", json={"role_key": "software-engineer"})
    assert r.status_code == 409 and r.json()["detail"] == "Your claim is waiting for staff approval."
    assert session.query(StudentTarget).count() == 0


def test_routes_and_set_target_commits(session):
    b, stu = _world(session)
    c = attach_account(session, stu, "stu@example.com")
    assert [r["key"] for r in c.get("/api/me/path/roles").json()] == ["software-engineer"]
    bad = c.put("/api/me/path/target", json={"role_key": "nope"})
    assert bad.status_code == 422 and bad.json()["detail"] == "Pick a role from the list."
    assert c.put("/api/me/path/target", json={"role_key": "software-engineer"}).status_code == 204
    with Session(test_engine) as other:
        t = other.get(StudentTarget, stu.id)
        assert t is not None and t.updated_at is not None
        first = t.updated_at
    body = c.get("/api/me/path").json()
    assert body["available"] and body["target_role_name"] == "Software Engineer"
    c.put("/api/me/path/target", json={"role_key": "software-engineer"})
    with Session(test_engine) as other:
        assert other.get(StudentTarget, stu.id).updated_at > first


def test_me_reports_is_student(session):
    b, stu = _world(session)
    old = make_person(session, b, "Old", batch_year=2019)
    session.commit()
    assert attach_account(session, stu, "s@example.com").get("/api/me").json()["is_student"] is True
    assert attach_account(session, old, "o@example.com").get("/api/me").json()["is_student"] is False


def test_job_at_company_does_not_hide_internship_gap(session):
    from tests.test_pathway_service import add_job

    b, stu = _world(session)
    add_job(session, stu, role="Analyst", company="TCS")
    session.commit()
    set_target(session, stu, "software-engineer")
    it = _items(gap_radar(session, stu))
    assert not it[("internships", "tcs")].has


def test_project_and_skill_has_use_their_own_kinds(session):
    b, stu = _world(session)
    dom = session.query(Entity).filter_by(kind=EntityKind.project_domain, key="web").one()
    py = session.query(Entity).filter_by(kind=EntityKind.skill, key="python").one()
    ev = Event(person_id=stu.id, kind=EventKind.course, entity_id=dom.id)
    session.add(ev)
    session.flush()
    session.add(EventSkill(event_id=ev.id, entity_id=py.id))
    session.commit()
    set_target(session, stu, "software-engineer")
    it = _items(gap_radar(session, stu))
    assert it[("skills", "python")].has  # skill on any of the student's events
    assert not it[("project_domains", "web")].has  # course event is not a project


def test_hidden_target_notice_and_rejected(session):
    from app.models import Visibility
    from tests.test_pathway_service import add_job

    b, stu = _world(session)
    priv = make_person(session, b, "Priv", visibility=Visibility.aggregate_only, batch_year=2020)
    add_job(session, priv, role="Quant")
    session.commit()
    with pytest.raises(LookupError):
        role_pathway(session, "CSE", "quant")
    with pytest.raises(PathError) as e:
        set_target(session, stu, "quant")
    assert e.value.status == 422 and e.value.detail == "Pick a role from the list."
    role = session.query(Entity).filter_by(kind=EntityKind.role, key="quant").one()
    session.add(StudentTarget(person_id=stu.id, role_entity_id=role.id))
    session.commit()
    r = gap_radar(session, stu)
    assert r.available is False and r.notice == NOTICE and r.target_role_key == "quant"


def test_gap_items_carry_entity_id_for_add_to_roadmap(session):
    """The web adds a gap to the roadmap by entity_id; that step then flips in_roadmap."""
    b, stu = _world(session)
    set_target(session, stu, "software-engineer")
    r = gap_radar(session, stu)
    kinds = {"courses": EntityKind.course, "internships": EntityKind.company,
             "skills": EntityKind.skill, "project_domains": EntityKind.project_domain}
    for item in r.items:
        ent = session.get(Entity, item.entity_id)
        assert ent is not None and (ent.kind, ent.key) == (kinds[item.list], item.key)
    gap = r.gaps[0]
    session.add(RoadmapStep(person_id=stu.id, title=gap.name, entity_id=gap.entity_id, position=0))
    session.commit()
    again = gap_radar(session, stu)
    assert [(i.list, i.key) for i in again.items if i.in_roadmap] == [(gap.list, gap.key)]
