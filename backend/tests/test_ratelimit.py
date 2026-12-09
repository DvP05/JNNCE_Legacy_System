from types import SimpleNamespace

import app.config
from app.ratelimit import RateLimiter, client_ip

TOO_MANY = "Too many requests. Try again in a few minutes."


def test_limiter_blocks_after_limit():
    rl = RateLimiter(limit=2, window_seconds=60)
    assert rl.hit("a") and rl.hit("a") and not rl.hit("a") and rl.hit("b")


def test_limiter_window_expires(monkeypatch):
    import app.ratelimit as rlmod

    now = [100.0]
    monkeypatch.setattr(rlmod.time, "monotonic", lambda: now[0])
    rl = RateLimiter(limit=1, window_seconds=10)
    assert rl.hit("a") and not rl.hit("a")
    now[0] += 11
    assert rl.hit("a")


def test_login_link_rate_limited_per_email(client):
    for _ in range(5):
        assert client.post("/api/auth/request-link", json={"email": "x@example.com"}).status_code == 202
    r = client.post("/api/auth/request-link", json={"email": "X@example.com"})
    assert r.status_code == 429 and r.json()["detail"] == TOO_MANY
    assert client.post("/api/auth/request-link", json={"email": "y@example.com"}).status_code == 202


def test_login_link_rate_limited_per_ip(client):
    for i in range(20):
        assert client.post("/api/auth/request-link", json={"email": f"u{i}@example.com"}).status_code == 202
    r = client.post("/api/auth/request-link", json={"email": "u99@example.com"})
    assert r.status_code == 429 and r.json()["detail"] == TOO_MANY


def test_search_rate_limited_per_ip(client):
    for _ in range(60):
        assert client.get("/api/search", params={"q": "tcs"}).status_code != 429
    r = client.get("/api/search", params={"q": "tcs"})
    assert r.status_code == 429 and r.json()["detail"] == TOO_MANY


def test_top_entities_shares_search_limit(client):
    for _ in range(60):
        client.get("/api/search", params={"q": "tcs"})
    r = client.get("/api/branches/CSE/top-entities", params={"kind": "company"})
    assert r.status_code == 429


def test_claim_and_vouch_rate_limited(member_client):
    for _ in range(20):
        assert member_client.post("/api/claim/preview", json={"token": "nope"}).status_code != 429
        assert member_client.post("/api/vouch/preview", json={"token": "nope"}).status_code != 429
    assert member_client.post("/api/claim/preview", json={"token": "nope"}).status_code == 429
    assert member_client.post("/api/vouch/preview", json={"token": "nope"}).status_code == 429


def test_client_ip_ignores_forwarded_header(monkeypatch):
    req = SimpleNamespace(client=SimpleNamespace(host="10.0.0.1"),
                          headers={"x-forwarded-for": "203.0.113.5, 10.0.0.1"})
    assert client_ip(req) == "10.0.0.1"
    monkeypatch.setattr(app.config.settings, "env", "production")
    assert client_ip(req) == "10.0.0.1"


def test_forged_forwarded_for_shares_one_bucket(client):
    for i in range(60):
        r = client.get("/api/search", params={"q": "tcs"}, headers={"X-Forwarded-For": f"1.2.3.{i}"})
        assert r.status_code != 429
    r = client.get("/api/search", params={"q": "tcs"}, headers={"X-Forwarded-For": "9.9.9.9"})
    assert r.status_code == 429


def test_limiter_drops_expired_keys(monkeypatch):
    import app.ratelimit as rlmod

    now = [100.0]
    monkeypatch.setattr(rlmod.time, "monotonic", lambda: now[0])
    rl = RateLimiter(limit=1, window_seconds=10)
    rl.hit("old")
    now[0] += 11
    rl.hit("new")
    assert "old" not in rl._hits and "new" in rl._hits
