import pytest
from sqlalchemy.orm import Session

from app.seed import seed_demo

BODY = {
    "branch_code": "CSE",
    "semester": 5,
    "items": ["Machine Learning", "Python", "DBMS"],
}


@pytest.fixture
def seeded(session: Session) -> Session:
    seed_demo(session, n_people=120)
    return session


def test_twins_endpoint_returns_five(client, seeded):
    r = client.post("/api/twins", json=BODY)
    assert r.status_code == 200
    body = r.json()
    assert len(body["twins"]) == 5
    assert body["suppressed"] is False
    assert body["outcome_distribution"]


def test_twins_semester_zero_422(client, seeded):
    assert client.post("/api/twins", json={**BODY, "semester": 0}).status_code == 422


def test_twins_semester_nine_422(client, seeded):
    assert client.post("/api/twins", json={**BODY, "semester": 9}).status_code == 422


def test_twins_empty_items_ok(client, seeded):
    r = client.post("/api/twins", json={**BODY, "items": []})
    assert r.status_code == 200
    assert r.json()["twins"] == []


def test_twins_unknown_branch_404(client, seeded):
    r = client.post("/api/twins", json={**BODY, "branch_code": "XXX"})
    assert r.status_code == 404
    assert r.json() == {"detail": "unknown branch"}


def test_twins_too_many_items_422(client, seeded):
    r = client.post("/api/twins", json={**BODY, "items": [f"i{n}" for n in range(51)]})
    assert r.status_code == 422


def test_twins_k_out_of_range_422(client, seeded):
    assert client.post("/api/twins", json={**BODY, "k": 4}).status_code == 422


def test_twins_item_over_100_chars_422(client, seeded):
    r = client.post("/api/twins", json={**BODY, "items": ["x" * 101]})
    assert r.status_code == 422
    assert client.post("/api/twins", json={**BODY, "items": ["x" * 100]}).status_code == 200
