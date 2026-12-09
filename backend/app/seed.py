"""Deterministic synthetic CSE demo dataset (fake names, seeded RNG, no real people).

``seed_demo`` only flushes; the CLI (``python -m app.seed``) owns the commit.
"""

import random
from datetime import date, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.entities import resolve_entity
from app.models import (
    Branch, Channel, CompanySegment as Seg, Consent, Entity, EntityKind as K, Event,
    EventKind, EventSkill, Person, PersonOrigin, Verification, Visibility,
)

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


def seed_demo(session: Session, branch_code: str = "CSE", n_people: int = 120, seed: int = 42) -> Branch:
    rng = random.Random(seed)
    branch = session.scalar(select(Branch).where(Branch.code == branch_code))
    if branch is None:
        branch = Branch(code=branch_code, name="Computer Science and Engineering")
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


def main() -> None:
    from app.config import settings
    from app.db import SessionLocal

    if settings.env == "production":
        raise SystemExit("Refusing to seed demo data when ENV=production")

    with SessionLocal() as session:
        _purge_branch(session, "CSE")
        seed_demo(session)
        session.commit()
    print("Seeded 120 people for CSE")


if __name__ == "__main__":
    main()
