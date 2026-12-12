"""Deterministic synthetic CSE (Data Science) demo dataset (fake names, seeded RNG, no real people).

``seed_demo`` only flushes; the CLI (``python -m app.seed``) owns the commit.
"""

import argparse
import random
from datetime import UTC, date, datetime, timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.branch import PILOT_BRANCH_CODE, PILOT_BRANCH_NAME
from app.entities import resolve_entity
from app.config import settings
from app.models import (
    Account, Branch, Channel, CompanySegment as Seg, Consent, ConsentPurpose, Entity,
    EntityKind as K, Event, EventKind, EventSkill, LetterStatus, Person, PersonOrigin, Proctor,
    ProctorMentee, RoadmapStep, StepStatus, StudentTarget, StudentUsn,
    TimeCapsuleLetter, Verification, Visibility,
)
from app.path.gap_radar import gap_radar, usable_target_roles

FIRST = ["Aarav", "Ananya", "Rohan", "Priya", "Karthik", "Divya", "Suresh", "Meghana",
         "Vivek", "Shruti", "Arjun", "Kavya", "Manoj", "Pooja", "Harsha", "Nikhil",
         "Sneha", "Rahul", "Deepika", "Varun", "Anjali", "Prajwal", "Lakshmi", "Sandeep"]
LAST = ["Gowda", "Shetty", "Hegde", "Nair", "Reddy", "Patil", "Kulkarni", "Bhat",
        "Rao", "Naik", "Iyer", "Joshi", "Desai", "Kumar", "Murthy", "Acharya"]

# role name -> (weight, electives it mostly takes, skills its projects use, project domains)
ROLES = {
    "Software Engineer": (34, ["Data Structures and Algorithms", "Operating Systems", "Web Technologies",
                               "Cloud Computing", "Distributed Systems", "Software Engineering"],
                          ["Java", "JavaScript", "React", "SQL", "Git", "Python"],
                          ["Web Development", "Cloud and DevOps", "Mobile Apps"]),
    "Data Analyst": (18, ["Data Mining", "Big Data Analytics", "DBMS", "Data Visualization",
                          "Statistics for Data Science"],
                     ["Python", "SQL", "Pandas", "Tableau", "Excel"],
                     ["Data Analytics", "Business Intelligence"]),
    "ML Engineer": (16, ["Machine Learning", "Deep Learning", "Artificial Intelligence",
                         "Natural Language Processing", "Computer Vision"],
                    ["Python", "TensorFlow", "PyTorch", "NumPy", "Scikit-learn"],
                    ["Machine Learning", "Computer Vision"]),
    "Cybersecurity Analyst": (11, ["Cryptography and Network Security", "Information Security",
                                   "Ethical Hacking", "Digital Forensics", "Computer Networks"],
                              ["Linux", "Wireshark", "Python", "Burp Suite", "Networking"],
                              ["Cybersecurity", "Network Systems"]),
    "Product Analyst": (9, ["Business Analytics", "Human Computer Interaction", "Data Visualization",
                            "Software Engineering", "DBMS"],
                        ["SQL", "Excel", "Figma", "Tableau", "Python"],
                        ["Business Intelligence", "Web Development"]),
    "Embedded Engineer": (12, ["Microcontrollers", "IoT", "Embedded Systems",
                               "Digital Signal Processing", "VLSI Design"],
                          ["C", "Embedded C", "Arduino", "Raspberry Pi", "RTOS"],
                          ["Embedded Systems", "IoT Systems"]),
}
GENERAL_COURSES = ["Compiler Design", "Computer Graphics", "Design and Analysis of Algorithms",
                   "Computer Networks", "DBMS", "Operating Systems", "Software Engineering"]
# (min, max) semester for courses with a natural slot; everything else is 3-8
COURSE_SEM = {"DBMS": (4, 5), "Machine Learning": (5, 5), "Data Structures and Algorithms": (3, 4),
              "Operating Systems": (4, 5), "Computer Networks": (5, 6), "Deep Learning": (6, 8)}

COMPANIES = {  # role -> [(name, segment)]
    "Software Engineer": [("TCS", Seg.service), ("Infosys", Seg.service), ("Accenture", Seg.service),
                          ("Zoho", Seg.product), ("Adobe", Seg.product), ("Razorpay", Seg.startup)],
    "Data Analyst": [("Cognizant", Seg.service), ("Wipro", Seg.service),
                     ("Walmart Global Tech India", Seg.gcc), ("Swiggy", Seg.startup)],
    "ML Engineer": [("Microsoft India", Seg.product), ("Target Bengaluru GCC", Seg.gcc),
                    ("Freshworks", Seg.startup), ("Infosys", Seg.service)],
    "Cybersecurity Analyst": [("Deloitte India", Seg.service), ("Accenture", Seg.service),
                              ("DRDO", Seg.govt_psu), ("Goldman Sachs Bengaluru GCC", Seg.gcc)],
    "Product Analyst": [("Flipkart", Seg.product), ("Intuit", Seg.product),
                        ("Walmart Global Tech India", Seg.gcc), ("Razorpay", Seg.startup)],
    "Embedded Engineer": [("Tata Elxsi", Seg.core), ("L&T Technology Services", Seg.core),
                          ("Bosch Global Software", Seg.core), ("BEL", Seg.govt_psu), ("ISRO", Seg.govt_psu)],
}
PROGRAMS = ["M.Tech CSE", "MS Computer Science", "MBA", "M.Sc Data Science"]
OTHER_TITLES = ["Startup founder", "Preparing for GATE", "Still searching"]
CHANNELS = [Channel.on_campus, Channel.off_campus, Channel.ppo, Channel.referral]
CHANNEL_W = [55, 20, 15, 10]
VERIF = [Verification.self_reported, Verification.peer_vouched,
         Verification.staff_verified, Verification.document_verified]
VERIF_W = [50, 25, 15, 10]
FIRST_BATCH, LAST_GRADUATED = 2019, 2025


def _sem_start(batch: int, sem: int) -> date:
    year = batch - 4 + sem // 2
    return date(year, 8 if sem % 2 else 1, 15)


def seed_demo(session: Session, branch_code: str = PILOT_BRANCH_CODE, n_people: int = 120, seed: int = 42) -> Branch:
    rng = random.Random(seed)
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        branch = Branch(code=branch_code, name=PILOT_BRANCH_NAME)
        session.add(branch)
        session.flush()

    cache: dict[tuple[K, str], Entity] = {}

    def ent(kind: K, name: str, segment: Seg | None = None) -> Entity:
        if (kind, name) not in cache:
            e = resolve_entity(session, kind, name)
            if segment is not None:
                e.segment = segment
            cache[(kind, name)] = e
        return cache[(kind, name)]

    def event(person: Person, kind: EventKind, entity: Entity | None, **kw) -> Event:
        ev = Event(person_id=person.id, kind=kind, entity_id=entity.id if entity else None,
                   verification=rng.choices(VERIF, VERIF_W)[0], **kw)
        session.add(ev)
        session.flush()
        return ev

    role_names = list(ROLES)
    total_w = sum(ROLES[r][0] for r in role_names)
    quota = [r for r in role_names for _ in range(round(n_people * ROLES[r][0] / total_w))]
    quota = (quota + [role_names[0]] * n_people)[:n_people]  # pad/trim rounding drift
    rng.shuffle(quota)  # exact role proportions, random assignment
    for i in range(n_people):
        batch = FIRST_BATCH + i % 8
        person = Person(branch_id=branch.id, display_name=f"{rng.choice(FIRST)} {rng.choice(LAST)}",
                        batch_year=batch, origin=PersonOrigin.seed,
                        visibility=Visibility.public_campus if rng.random() < 0.7 else Visibility.aggregate_only)
        session.add(person)
        session.flush()
        role = quota[i]
        _, pool, skills, domains = ROLES[role]
        role_ent = ent(K.role, role)
        graduated = batch <= LAST_GRADUATED

        # courses: ~75% from the role's own electives, rest general (strong role signal)
        wanted = rng.randint(4, 8)
        picked: list[str] = []
        while len(picked) < wanted:
            c = rng.choice(pool if rng.random() < 0.75 else GENERAL_COURSES)
            if c not in picked:
                picked.append(c)
        for c in picked:
            lo, hi = COURSE_SEM.get(c, (3, 8))
            event(person, EventKind.course, ent(K.course, c), semester=rng.randint(lo, hi))

        # projects: first one often early (semester 4-5) so early-stage twin queries have signal
        for j in range(rng.randint(1, 3)):
            sem = rng.choice([4, 5]) if j == 0 and rng.random() < 0.7 else rng.randint(4, 8)
            domain = rng.choice(domains)
            ev = event(person, EventKind.project, ent(K.project_domain, domain), semester=sem,
                       title=f"{domain} project", start_date=_sem_start(batch, sem))
            chosen = rng.sample(skills, rng.randint(2, 4))
            if role in ("ML Engineer", "Data Analyst") and "Python" not in chosen and rng.random() < 0.8:
                chosen[0] = "Python"
            for s in chosen:
                session.add(EventSkill(event_id=ev.id, entity_id=ent(K.skill, s).id))
        session.flush()

        # outcome decided first so a ppo job can force a matching internship
        outcome = None
        if graduated:
            roll = rng.random()
            outcome = "job" if roll < 0.70 else "higher_study" if roll < 0.85 else "other"
        n_intern = rng.choices([0, 1, 2], [20, 45, 35])[0]
        job_company = rng.choice(COMPANIES[role])
        channel = rng.choices(CHANNELS, CHANNEL_W)[0]
        is_ppo = outcome == "job" and channel == Channel.ppo
        if is_ppo:
            n_intern = max(n_intern, 1)
        if is_ppo:
            others = [c for c in COMPANIES[role] if c != job_company]
            interns = [job_company] + rng.sample(others, n_intern - 1)
        else:
            interns = rng.sample(COMPANIES[role], n_intern)
        for sem, (name, seg) in zip(rng.sample([6, 7, 8], n_intern), interns):
            start = _sem_start(batch, sem) + timedelta(days=rng.randint(60, 100))
            # entity_id is NOT NULL: use the company (never the role, which would leak the outcome)
            company = ent(K.company, name, seg)
            event(person, EventKind.internship, company, semester=sem, title=f"Internship at {name}",
                  org_entity_id=company.id, start_date=start,
                  end_date=start + timedelta(days=60))

        grad_day = date(batch, 6, 1)
        if outcome == "job":
            name, seg = job_company
            event(person, EventKind.job, role_ent, channel=channel, title=role,
                  org_entity_id=ent(K.company, name, seg).id,
                  start_date=grad_day + timedelta(days=rng.randint(30, 150)))
        elif outcome == "higher_study":
            event(person, EventKind.higher_study, ent(K.program, rng.choice(PROGRAMS)),
                  start_date=date(batch, 8, 1) + timedelta(days=rng.randint(0, 40)))
        elif outcome == "other":
            event(person, EventKind.other_outcome, None, title=rng.choice(OTHER_TITLES),
                  start_date=grad_day + timedelta(days=rng.randint(30, 200)))
    session.flush()
    return branch


def _purge_branch(session: Session, code: str) -> None:
    ids = select(Person.id).join(Branch, Branch.id == Person.branch_id).where(Branch.code == code)
    ev_ids = select(Event.id).where(Event.person_id.in_(ids))
    session.execute(delete(EventSkill).where(EventSkill.event_id.in_(ev_ids)))
    session.execute(delete(Event).where(Event.person_id.in_(ids)))
    session.execute(delete(Consent).where(Consent.person_id.in_(ids)))
    session.execute(delete(Person).where(Person.id.in_(ids)))


PROCTORS = [("proctor1@example.com", "Dr. A. Rao"), ("proctor2@example.com", "Dr. B. Shetty"),
            ("proctor3@example.com", "Prof. C. Nayak"), ("proctor4@example.com", "Prof. D. Kulkarni")]
DEMO_STUDENTS = 32
NOT_SHARING = {6, 12, 19, 25, 29, 32}  # student numbers who keep their path private
RECENT_DISCUSSED = {1, 3, 5, 8, 10, 14, 17, 20, 24, 27}  # 10 mentees talked to lately
STEP_KIND = {"courses": "course", "internships": "internship", "skills": "skill",
             "project_domains": "project"}
FALLBACK_ROLES = ["Software Engineer", "Data Analyst"]
STEP_STATUSES = [StepStatus.done, StepStatus.doing, StepStatus.planned, StepStatus.done,
                 StepStatus.planned, StepStatus.doing, StepStatus.planned, StepStatus.done]
EXTRA_STEPS = ["Talk to a senior about {role}", "Update my resume", "Join a coding contest",
               "Build a portfolio project", "Revise core CS subjects"]


def _ensure_usable_roles(session: Session, branch: Branch) -> None:
    """Make at least two roles non-suppressed with base-trusted (origin=seed) seniors."""
    if len(usable_target_roles(session, branch.code)) >= 2:
        return
    for role in FALLBACK_ROLES:
        _, pool, skills, domains = ROLES[role]
        role_ent = resolve_entity(session, K.role, role)
        have = session.scalar(
            select(func.count(func.distinct(Event.person_id)))
            .join(Person, Person.id == Event.person_id)
            .where(Person.branch_id == branch.id, Event.kind == EventKind.job,
                   Event.entity_id == role_ent.id)
        ) or 0
        for n in range(max(settings.k_min + 1 - have, 0)):
            person = Person(branch_id=branch.id, display_name=f"{FIRST[n]} {LAST[n]}",
                            batch_year=2024, origin=PersonOrigin.seed,
                            visibility=Visibility.public_campus)
            session.add(person)
            session.flush()
            company = resolve_entity(session, K.company, COMPANIES[role][0][0])
            session.add(Event(person_id=person.id, kind=EventKind.job, entity_id=role_ent.id,
                              title=role, org_entity_id=company.id, channel=Channel.on_campus))
            for c in pool[:2]:
                session.add(Event(person_id=person.id, kind=EventKind.course,
                                  entity_id=resolve_entity(session, K.course, c).id, semester=5))
            session.add(Event(person_id=person.id, kind=EventKind.internship, entity_id=company.id,
                              org_entity_id=company.id, title=f"Internship at {COMPANIES[role][0][0]}"))
            ev = Event(person_id=person.id, kind=EventKind.project,
                       entity_id=resolve_entity(session, K.project_domain, domains[0]).id,
                       title=f"{domains[0]} project")
            session.add(ev)
            session.flush()
            for sk in skills[:3]:
                session.add(EventSkill(event_id=ev.id, entity_id=resolve_entity(session, K.skill, sk).id))
        session.flush()


def _grant_once(session: Session, account: Account, person: Person, purpose: ConsentPurpose) -> None:
    from app.profile.service import _grant

    active = session.scalar(
        select(Consent.id).where(Consent.person_id == person.id, Consent.purpose == purpose,
                                 Consent.withdrawn_at.is_(None))
    )
    if active is None:
        _grant(session, account, person, purpose)


def seed_proctor_demo(session: Session, branch_code: str = PILOT_BRANCH_CODE) -> dict:
    """Fixed, idempotent proctor-loop demo: 4 proctors, 32 students with accounts, 8 mentees each.

    Only flushes; the caller commits.
    """
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        branch = Branch(code=branch_code, name=PILOT_BRANCH_NAME)
        session.add(branch)
        session.flush()
    _ensure_usable_roles(session, branch)
    roles = usable_target_roles(session, branch_code)
    now = datetime.now(UTC)
    year = now.year

    proctors = []
    for email, name in PROCTORS:
        pr = session.scalar(select(Proctor).where(Proctor.branch_id == branch.id, Proctor.email == email))
        if pr is None:
            pr = Proctor(branch_id=branch.id, email=email, name=name)
            session.add(pr)
            session.flush()
        proctors.append(pr)

    sharing = 0
    for n in range(1, DEMO_STUDENTS + 1):
        email = f"student{n:02d}@example.com"
        batch = year + (n - 1) % 4
        name = f"{FIRST[(n * 5) % len(FIRST)]} {LAST[(n * 7) % len(LAST)]}"
        public = n % 3 != 0
        visibility = Visibility.public_campus if public else Visibility.aggregate_only
        usn = f"4JN{(batch - 4) % 100:02d}CD{100 + n:03d}"

        account = session.scalar(select(Account).where(func.lower(Account.email) == email))
        if account is None:
            account = Account(email=email)
            session.add(account)
            session.flush()
        person = session.get(Person, account.person_id) if account.person_id else None
        if person is None:
            person = Person(branch_id=branch.id, display_name=name, batch_year=batch,
                            visibility=visibility, claimed=True, origin=PersonOrigin.self_service)
            session.add(person)
            session.flush()
            account.person_id = person.id
        account.adult_attested_at = account.adult_attested_at or now
        _grant_once(session, account, person, ConsentPurpose.profile_storage)
        if person.visibility == Visibility.public_campus:
            _grant_once(session, account, person, ConsentPurpose.public_campus_listing)
        shares = n not in NOT_SHARING
        sharing += shares
        if shares:
            _grant_once(session, account, person, ConsentPurpose.proctor_sharing)

        if session.get(StudentUsn, person.id) is None:
            session.add(StudentUsn(person_id=person.id, branch_id=branch.id, usn=usn))
        mentee = session.scalar(select(ProctorMentee).where(ProctorMentee.branch_id == branch.id,
                                                            ProctorMentee.usn == usn))
        if mentee is None:
            mentee = ProctorMentee(proctor_id=proctors[(n - 1) // 8].id, branch_id=branch.id, usn=usn,
                                   mentee_name=name, mentee_batch_year=batch)
            session.add(mentee)
        if n in RECENT_DISCUSSED and mentee.last_discussed_at is None:
            mentee.last_discussed_at = now - timedelta(days=2 + n % 25)

        target = session.get(StudentTarget, person.id)
        if target is None:
            role = roles[n % len(roles)]
            role_ent = session.scalar(select(Entity).where(Entity.kind == K.role, Entity.key == role.key))
            session.add(StudentTarget(person_id=person.id, role_entity_id=role_ent.id))
            session.flush()
        has_steps = session.scalar(
            select(func.count()).select_from(RoadmapStep).where(RoadmapStep.person_id == person.id))
        if not has_steps:
            gaps = gap_radar(session, person).gaps
            total = 3 + n % 6
            from_gaps = min(len(gaps), max(2, total - 2))
            role_name = session.get(Entity, session.get(StudentTarget, person.id).role_entity_id).name
            titles: list[tuple[str, int | None, str | None]] = [
                (f"Learn {g.name}"[:120] if g.list == "skills" else g.name[:120], g.entity_id,
                 STEP_KIND[g.list]) for g in gaps[:from_gaps]]
            for extra in EXTRA_STEPS:
                if len(titles) >= total:
                    break
                titles.append((extra.format(role=role_name)[:120], None, None))
            for pos, (title, eid, kind) in enumerate(titles):
                status = STEP_STATUSES[(n + pos) % len(STEP_STATUSES)]
                session.add(RoadmapStep(
                    person_id=person.id, title=title, entity_id=eid, kind=kind, status=status,
                    position=pos, note=None,
                    updated_at=now - timedelta(days=(n + pos) % 20) if status == StepStatus.done else now))
        session.flush()

    session.flush()
    return {"proctors": len(proctors), "students": DEMO_STUDENTS, "sharing": sharing,
            "mentees": session.scalar(select(func.count()).select_from(ProctorMentee)
                                      .where(ProctorMentee.branch_id == branch.id))}


DEMO_ALUMNI = [  # (email, name, batch offset, role, company, card slug)
    ("alumni1@example.com", "Meera Hegde", 3, "Software Engineer", "Zoho", "demoalumni01"),
    ("alumni2@example.com", "Rohan Bhat", 2, "Data Analyst", "Swiggy", "demoalumni02"),
]
DEMO_LETTERS = [  # (alumnus index, open semester, body)
    (0, 3, "In second year I thought the job was about knowing many languages. It was about "
           "finishing small things. Pick one project this semester and ship it, however plain."),
    (0, 5, "Placement season felt far away until it was suddenly here. Read two real interview "
           "write-ups from seniors every week; it takes the fear out of the first round."),
    (1, 7, "Most of my first year at work was reading other people's queries. The seniors who "
           "helped me most were the ones who explained why, not just what. Find that person early."),
]


def seed_growth_demo(session: Session, branch_code: str = PILOT_BRANCH_CODE) -> dict:
    """Fixed, idempotent Phase 6 demo: 2 public alumni with Legacy Cards, 3 published letters.

    Only flushes; the caller commits.
    """
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        branch = Branch(code=branch_code, name=PILOT_BRANCH_NAME)
        session.add(branch)
        session.flush()
    now = datetime.now(UTC)
    people: list[Person] = []
    for email, name, ago, role, company, slug in DEMO_ALUMNI:
        account = session.scalar(select(Account).where(func.lower(Account.email) == email))
        if account is None:
            account = Account(email=email)
            session.add(account)
            session.flush()
        person = session.get(Person, account.person_id) if account.person_id else None
        if person is None:
            # origin=seed is base-trusted, so the alumnus counts without a vouch; claimed makes them an alumnus
            person = Person(branch_id=branch.id, display_name=name, batch_year=now.year - ago,
                            visibility=Visibility.public_campus, claimed=True, origin=PersonOrigin.seed)
            session.add(person)
            session.flush()
            account.person_id = person.id
        account.adult_attested_at = account.adult_attested_at or now
        _grant_once(session, account, person, ConsentPurpose.profile_storage)
        _grant_once(session, account, person, ConsentPurpose.public_campus_listing)
        person.card_enabled = True
        person.card_slug = slug
        role_ent = resolve_entity(session, K.role, role)
        if session.scalar(select(Event.id).where(Event.person_id == person.id,
                                                 Event.kind == EventKind.job)) is None:
            session.add(Event(person_id=person.id, kind=EventKind.job, entity_id=role_ent.id,
                              title=role, org_entity_id=resolve_entity(session, K.company, company).id,
                              channel=Channel.on_campus,
                              start_date=date(person.batch_year, 7, 1)))
        people.append(person)
        session.flush()

    for idx, sem, body in DEMO_LETTERS:
        role_ent = resolve_entity(session, K.role, DEMO_ALUMNI[idx][3])
        have = session.scalar(select(TimeCapsuleLetter.id).where(
            TimeCapsuleLetter.author_person_id == people[idx].id,
            TimeCapsuleLetter.role_entity_id == role_ent.id,
            TimeCapsuleLetter.open_semester == sem))
        if have is None:
            session.add(TimeCapsuleLetter(author_person_id=people[idx].id, role_entity_id=role_ent.id,
                                          open_semester=sem, body=body, status=LetterStatus.published,
                                          decided_at=now))
    session.flush()
    return {"alumni": len(people), "letters": len(DEMO_LETTERS)}


def main() -> None:
    from app.db import SessionLocal

    parser = argparse.ArgumentParser(prog="app.seed")
    parser.add_argument("--demo", action="store_true",
                        help="add the proctor-loop demo data (additive, idempotent)")
    args = parser.parse_args()

    if settings.env == "production":
        raise SystemExit("Refusing to seed demo data when ENV=production")

    with SessionLocal() as session:
        if args.demo:
            has_people = session.scalar(
                select(func.count()).select_from(Person).join(Branch, Branch.id == Person.branch_id)
                .where(Branch.code == PILOT_BRANCH_CODE)
            )
            if not has_people:
                seed_demo(session)
            counts = seed_proctor_demo(session)
            growth = seed_growth_demo(session)
            session.commit()
            print(f"Proctor demo ready: {counts}")
            print(f"Growth demo ready: {growth}")
            return
        _purge_branch(session, PILOT_BRANCH_CODE)
        seed_demo(session)
        session.commit()
    print("Seeded 120 people for CSE (Data Science)")


if __name__ == "__main__":
    main()
