import pytest
from sqlalchemy.orm import Session

from app.entities import resolve_entity
from app.models import (
    Branch,
    Channel,
    CompanySegment,
    EntityKind,
    Event,
    EventKind,
    EventSkill,
    Person,
    PersonOrigin,
    Verification,
    Visibility,
)
from app.pathway.schemas import PatternRow
from app.pathway.service import list_roles, role_pathway


def make_branch(session: Session, code: str = "CSE") -> Branch:
    b = Branch(code=code, name=code)
    session.add(b)
    session.flush()
    return b


def make_person(
    session: Session,
    branch: Branch,
    name: str,
    visibility: Visibility = Visibility.public_campus,
    batch_year: int = 2022,
) -> Person:
    p = Person(
        branch_id=branch.id, display_name=name, batch_year=batch_year, visibility=visibility,
        origin=PersonOrigin.seed,
    )
    session.add(p)
    session.flush()
    return p


def add_job(
    session: Session,
    person: Person,
    role: str = "Software Engineer",
    company: str | None = None,
    channel: Channel | None = None,
    verification: Verification = Verification.self_reported,
    segment: CompanySegment | None = None,
) -> Event:
    role_e = resolve_entity(session, EntityKind.role, role)
    org = None
    if company:
        org = resolve_entity(session, EntityKind.company, company)
        if segment:
            org.segment = segment
    ev = Event(
        person_id=person.id,
        kind=EventKind.job,
        entity_id=role_e.id,
        org_entity_id=org.id if org else None,
        channel=channel,
        verification=verification,
    )
    session.add(ev)
    session.flush()
    return ev


def add_internship(session: Session, person: Person, company: str) -> Event:
    c = resolve_entity(session, EntityKind.company, company)
    ev = Event(
        person_id=person.id, kind=EventKind.internship, entity_id=c.id, org_entity_id=c.id
    )
    session.add(ev)
    session.flush()
    return ev


def add_course(session: Session, person: Person, name: str) -> Event:
    c = resolve_entity(session, EntityKind.course, name)
    ev = Event(person_id=person.id, kind=EventKind.course, entity_id=c.id, semester=3)
    session.add(ev)
    session.flush()
    return ev


def cohort(session: Session, branch: Branch, n: int, **job_kw) -> list[Person]:
    people = []
    for i in range(n):
        p = make_person(session, branch, f"Person {i}", batch_year=2020 + i % 4)
        add_job(session, p, **job_kw)
        people.append(p)
    return people


def test_pathway_counts_distinct_people(session):
    b = make_branch(session)
    people = cohort(session, b, 7)
    for p in people[:5]:
        add_internship(session, p, "TCS")
    add_internship(session, people[0], "TCS")  # duplicate event, same person
    add_internship(session, people[0], "Infosys")
    add_internship(session, people[1], "Infosys")
    r = role_pathway(session, "CSE", "software-engineer")
    row = next(x for x in r.internships if x.key == "tcs")
    assert row.people == 5  # distinct people, not 6 events
    assert row.share == 0.71
    # Infosys (2 people) is withheld and counted.
    assert [x.key for x in r.internships] == ["tcs"]
    assert r.hidden_rows["internships"] == 1


def test_pathway_suppressed_at_four(session):
    b = make_branch(session)
    people = cohort(session, b, 4)
    add_course(session, people[0], "DBMS")
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.suppressed is True
    assert r.cohort_size is None
    assert r.courses == []
    assert r.seniors == []
    assert r.skills == [] and r.entry_channels == [] and r.ppo_companies == []


def test_pathway_not_suppressed_at_five(session):
    b = make_branch(session)
    people = cohort(session, b, 5)
    for p in people:
        add_course(session, p, "DBMS")
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.suppressed is False
    assert r.cohort_size == 5
    assert r.courses[0].name == "DBMS"
    assert len(r.seniors) == 5


def test_pathway_hides_aggregate_only_names(session):
    b = make_branch(session)
    for i in range(4):
        add_job(session, make_person(session, b, f"Public{i}"))
    for i in range(2):
        add_job(session, make_person(session, b, f"Secret{i}", Visibility.aggregate_only))
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.cohort_size == 6
    assert len(r.seniors) == 4
    dump = r.model_dump_json()
    assert "Secret0" not in dump and "Secret1" not in dump


def test_pathway_verified_only_filters_cohort(session):
    b = make_branch(session)
    for i in range(4):
        add_job(session, make_person(session, b, f"V{i}"), verification=Verification.staff_verified)
    for i in range(2):
        add_job(session, make_person(session, b, f"S{i}"))
    assert role_pathway(session, "CSE", "software-engineer").cohort_size == 6
    r = role_pathway(session, "CSE", "software-engineer", verified_only=True)
    assert r.cohort_size is None
    assert r.suppressed is True
    assert r.verified_only is True


def test_pathway_share_rounding(session):
    b = make_branch(session)
    people = cohort(session, b, 7)
    for p in people[:5]:
        add_course(session, p, "DBMS")
    add_course(session, people[0], "Compilers")  # 1 person: withheld
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.courses[0].people == 5
    assert r.courses[0].share == 0.71
    assert len(r.courses) == 1 and r.hidden_rows["courses"] == 1


def test_unknown_role_raises(session):
    make_branch(session)
    with pytest.raises(LookupError):
        role_pathway(session, "CSE", "nope")
    with pytest.raises(LookupError):
        role_pathway(session, "XXX", "nope")


def test_doorways_counted_per_person(session):
    b = make_branch(session)
    cohort(
        session, b, 5, company="Infosys", channel=Channel.on_campus, segment=CompanySegment.service
    )
    for i in range(5):
        p = make_person(session, b, f"Ppo{i}")
        add_job(session, p, company="TCS", channel=Channel.ppo, segment=CompanySegment.service)
        if i == 0:  # second PPO job event for the same person
            add_job(session, p, company="TCS", channel=Channel.ppo, segment=CompanySegment.service)
    for i in range(2):
        add_job(session, make_person(session, b, f"Ref{i}"), company="Wipro", channel=Channel.referral)
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.cohort_size == 12
    ppo = next(x for x in r.entry_channels if x.key == "ppo")
    assert ppo.people == 5 and ppo.name == "PPO from internship"
    assert r.ppo_companies == [PatternRow(key="tcs", name="TCS", people=5, share=0.42)]
    svc = next(x for x in r.company_segments if x.key == "service")
    assert svc.people == 10 and svc.name == "Service"
    assert {x.key for x in r.entry_channels} == {"on_campus", "ppo"}
    assert r.hidden_rows["entry_channels"] == 1  # referral (2 people)


def test_skills_from_any_event_and_seniors_card(session):
    b = make_branch(session)
    people = cohort(session, b, 5, company="TCS")
    sk = resolve_entity(session, EntityKind.skill, "Python")
    rare = resolve_entity(session, EntityKind.skill, "Rust")
    proj = resolve_entity(session, EntityKind.project_domain, "Web")
    for i, p in enumerate(people):
        ev = Event(person_id=p.id, kind=EventKind.project, entity_id=proj.id)
        session.add(ev)
        session.flush()
        session.add(EventSkill(event_id=ev.id, entity_id=sk.id))
        if i == 0:
            session.add(EventSkill(event_id=ev.id, entity_id=rare.id))
    session.flush()
    r = role_pathway(session, "CSE", "software-engineer")
    assert [x.key for x in r.skills] == ["python"] and r.skills[0].people == 5
    assert r.hidden_rows["skills"] == 1
    assert r.project_domains[0].key == "web"
    assert r.seniors[0].current_title == "Software Engineer"
    assert r.seniors[0].company == "TCS"
    years = [s.batch_year for s in r.seniors]
    assert years == sorted(years, reverse=True)


def test_list_roles_hides_small_counts(session):
    b = make_branch(session)
    cohort(session, b, 3, role="Data Analyst")
    cohort(session, b, 5)
    roles = list_roles(session, "CSE")
    assert [(r.key, r.people) for r in roles] == [
        ("software-engineer", 5),
        ("data-analyst", None),
    ]
    with pytest.raises(LookupError):
        list_roles(session, "XXX")


def test_list_roles_hides_small_all_private_role_and_pathway_404(session):
    b = make_branch(session)
    for i in range(5):
        add_job(session, make_person(session, b, f"P{i}"), "Software Engineer")
    solo = make_person(session, b, "Solo", Visibility.aggregate_only)
    add_job(session, solo, "Founder, Shetty Robotics")
    pair = [
        make_person(session, b, "Pub", Visibility.public_campus),
        make_person(session, b, "Priv", Visibility.aggregate_only),
    ]
    for p in pair:
        add_job(session, p, "Data Scientist")
    session.flush()
    roles = {r.name: r.people for r in list_roles(session, "CSE")}
    assert "Founder, Shetty Robotics" not in roles
    assert roles["Software Engineer"] == 5
    assert roles["Data Scientist"] is None
    with pytest.raises(LookupError):
        role_pathway(session, "CSE", "founder-shetty-robotics")
    assert role_pathway(session, "CSE", "data-scientist").suppressed is True
