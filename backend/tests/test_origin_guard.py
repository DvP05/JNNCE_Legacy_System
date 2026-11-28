import pytest

from app.seed import seed_demo

BODY = {"branch_code": "CSE", "semester": 5, "items": ["Python", "DBMS"]}


@pytest.fixture
def seeded(session):
    seed_demo(session, n_people=120)


def test_no_cookie_no_origin_allowed(client, seeded):
    assert client.post("/api/twins", json=BODY).status_code == 200


def test_cookie_with_evil_origin_403(client):
    client.cookies.set("legacy_session", "x")
    r = client.post("/api/auth/logout", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert r.json() == {"detail": "bad origin"}


def test_cookie_without_origin_403(client):
    client.cookies.set("legacy_session", "x")
    assert client.post("/api/auth/logout").status_code == 403


def test_cookie_with_good_origin_ok(client):
    client.cookies.set("legacy_session", "x")
    r = client.post("/api/auth/logout", headers={"Origin": "http://localhost:3000"})
    assert r.status_code == 204


def test_api_me_mutation_requires_origin_even_without_cookie(client):
    r = client.post("/api/me/anything", headers={"Origin": "https://evil.example"})
    assert r.status_code == 403
    assert r.json() == {"detail": "bad origin"}


def test_get_is_never_guarded(client):
    client.cookies.set("legacy_session", "x")
    assert client.get("/api/health", headers={"Origin": "https://evil.example"}).status_code == 200


def test_api_meta_not_treated_as_api_me(client):
    r = client.post("/api/meta", headers={"Origin": "https://evil.example"})
    assert r.status_code in (404, 405)
