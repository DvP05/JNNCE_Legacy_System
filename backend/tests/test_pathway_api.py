import pytest
from sqlalchemy.orm import Session

from app.seed import seed_demo


@pytest.fixture
def seeded(session: Session) -> Session:
    seed_demo(session, n_people=120)
    return session


def test_roles_endpoint_lists_six_roles(client, seeded):
    r = client.get("/api/branches/CSE/roles")
    assert r.status_code == 200
    body = r.json()
    assert len(body) == 6
    assert all(item["people"] >= 5 for item in body)


def test_roles_unknown_branch_404(client, seeded):
    r = client.get("/api/branches/XXX/roles")
    assert r.status_code == 404
    assert r.json() == {"detail": "unknown branch or role"}


def test_pathway_endpoint_ok(client, seeded):
    r = client.get("/api/branches/CSE/roles/ml-engineer/pathway")
    assert r.status_code == 200
    body = r.json()
    assert body["cohort_size"] >= 5
    assert body["courses"]
    assert set(body["hidden_rows"]) == {
        "courses", "internships", "skills", "project_domains",
        "entry_channels", "company_segments", "ppo_companies",
    }
    for name in body["hidden_rows"]:
        assert all(row["people"] >= 5 for row in body[name])


def test_pathway_unknown_role_404(client, seeded):
    r = client.get("/api/branches/CSE/roles/nope/pathway")
    assert r.status_code == 404
    assert r.json() == {"detail": "unknown branch or role"}


def test_pathway_top_n_out_of_range_422(client, seeded):
    r = client.get("/api/branches/CSE/roles/ml-engineer/pathway?top_n=0")
    assert r.status_code == 422
