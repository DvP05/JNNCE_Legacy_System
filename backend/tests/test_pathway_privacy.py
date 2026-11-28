from app.pathway.service import role_pathway
from tests.test_pathway_service import (
    Channel,
    add_course,
    add_job,
    cohort,
    make_branch,
    make_person,
)

LISTS = {
    "courses",
    "internships",
    "skills",
    "project_domains",
    "entry_channels",
    "company_segments",
    "ppo_companies",
}


def test_cohort_size_none_below_k(session):
    b = make_branch(session)
    cohort(session, b, 4)
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.cohort_size is None
    assert r.suppressed is True
    assert set(r.hidden_rows) == LISTS and all(v == 0 for v in r.hidden_rows.values())


def test_rows_below_k_withheld(session):
    b = make_branch(session)
    people = cohort(session, b, 6)
    for p in people[:5]:
        add_course(session, p, "DBMS")
    for p in people[:2]:
        add_course(session, p, "Compilers")
    r = role_pathway(session, "CSE", "software-engineer")
    assert [c.key for c in r.courses] == ["dbms"]
    assert r.hidden_rows["courses"] == 1
    assert set(r.hidden_rows) == LISTS


def test_ppo_companies_min_cell(session):
    b = make_branch(session)
    cohort(session, b, 4)
    for i in range(2):
        add_job(session, make_person(session, b, f"P{i}"), company="TCS", channel=Channel.ppo)
    r = role_pathway(session, "CSE", "software-engineer")
    assert r.cohort_size == 6
    assert r.ppo_companies == []
    assert r.hidden_rows["ppo_companies"] == 1


def test_top_n_counts_visible_rows(session):
    b = make_branch(session)
    people = cohort(session, b, 6)
    for i in range(8):
        for p in people[:5]:
            add_course(session, p, f"Course {i}")
    r = role_pathway(session, "CSE", "software-engineer", top_n=3)
    assert len(r.courses) == 3
    assert r.hidden_rows["courses"] == 0
