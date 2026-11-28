import json
import re
from datetime import timedelta

import pytest
from sqlalchemy import text

from app.auth import tokens
from app.auth.email import FileEmailSender, get_email_sender
from app.config import Settings, settings
from pydantic import ValidationError
from app.models import Account, AccountRole, LoginToken


class Recorder:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    def send(self, to: str, subject: str, body: str) -> None:
        self.sent.append((to, subject, body))


@pytest.fixture
def outbox(client) -> Recorder:
    rec = Recorder()
    client.app.dependency_overrides[get_email_sender] = lambda: rec
    return rec


def _token_from(rec: Recorder) -> str:
    m = re.search(r"/auth/verify\?token=([\w-]+)", rec.sent[-1][2])
    assert m
    return m.group(1)


def _verify(client, token):
    return client.post(
        "/api/auth/verify", json={"token": token}, headers={"Origin": "http://localhost:3000"}
    )


def _login(client, outbox, email="Student@Example.com"):
    client.post("/api/auth/request-link", json={"email": email})
    r = _verify(client, _token_from(outbox))
    assert r.status_code == 200
    return r


def test_request_link_always_202(client, outbox, session):
    session.add(Account(email="known@example.com"))
    session.commit()
    a = client.post("/api/auth/request-link", json={"email": "known@example.com"})
    b = client.post("/api/auth/request-link", json={"email": "nobody@example.com"})
    assert a.status_code == b.status_code == 202
    assert a.json() == b.json() == {"status": "sent"}


def test_email_body_and_subject(client, outbox):
    client.post("/api/auth/request-link", json={"email": "a@example.com"})
    to, subject, body = outbox.sent[0]
    assert subject == "Your JNNCE Legacy sign-in link"
    assert "This link expires in 15 minutes." in body
    assert f"{settings.public_base_url}/auth/verify?token=" in body


def test_link_rate_limited(client, outbox):
    r1 = client.post("/api/auth/request-link", json={"email": "a@example.com"})
    r2 = client.post("/api/auth/request-link", json={"email": " A@Example.com "})
    assert r1.status_code == r2.status_code == 202
    assert len(outbox.sent) == 1


def test_verify_sets_cookie_and_creates_account(client, outbox, session):
    r = _login(client, outbox)
    assert r.json() == {"redirect": "/me"}
    cookie = r.headers["set-cookie"].lower()
    assert "legacy_session=" in cookie
    assert "httponly" in cookie
    assert "samesite=lax" in cookie
    assert "path=/" in cookie
    acc = session.query(Account).one()
    assert acc.email == "student@example.com"
    assert acc.role == AccountRole.member
    assert acc.last_login_at is not None


def test_token_single_use(client, outbox):
    _login(client, outbox)
    r = _verify(client, _token_from(outbox))
    assert r.status_code == 400
    assert r.json() == {"detail": "link invalid or expired"}
    assert "set-cookie" not in r.headers


def test_unknown_token_400(client):
    assert _verify(client, "nope").status_code == 400


def test_token_expired(client, outbox, monkeypatch):
    client.post("/api/auth/request-link", json={"email": "a@example.com"})
    real = tokens.utcnow
    monkeypatch.setattr(tokens, "utcnow", lambda: real() + timedelta(minutes=16))
    r = _verify(client, _token_from(outbox))
    assert r.status_code == 400
    assert "set-cookie" not in r.headers


def test_token_hash_only_stored(client, outbox, session):
    client.post("/api/auth/request-link", json={"email": "a@example.com"})
    raw = _token_from(outbox)
    row = session.query(LoginToken).one()
    assert row.token_hash != raw
    assert len(row.token_hash) == 64
    for table in ("login_token", "account", "consent"):
        dump = session.execute(text(f'SELECT t::text FROM "{table}" t')).scalars().all()
        assert not any(raw in d for d in dump)


def test_me_requires_session(client):
    r = client.get("/api/me")
    assert r.status_code == 401
    assert r.json() == {"detail": "not signed in"}


def test_me_after_login(client, outbox):
    _login(client, outbox)
    r = client.get("/api/me")
    assert r.status_code == 200
    assert r.json() == {
        "account": {"email": "student@example.com", "role": "member"},
        "person": None,
    }


def test_tampered_cookie_rejected(client, outbox):
    _login(client, outbox)
    value = client.cookies.get("legacy_session")
    client.cookies.clear()
    client.cookies.set("legacy_session", value[:-2] + ("aa" if value[-2:] != "aa" else "bb"))
    assert client.get("/api/me").status_code == 401


def test_cookie_for_deleted_account_rejected(client, outbox, session):
    _login(client, outbox)
    session.query(Account).delete()
    session.commit()
    assert client.get("/api/me").status_code == 401


def test_admin_email_gets_staff_role(client, outbox, monkeypatch, session):
    monkeypatch.setattr(settings, "admin_emails", ["Boss@Example.com"])
    _login(client, outbox, "boss@example.com")
    assert session.query(Account).one().role == AccountRole.staff


def test_logout_clears_cookie(client, outbox):
    _login(client, outbox)
    r = client.post("/api/auth/logout", headers={"Origin": "http://localhost:3000"})
    assert r.status_code == 204
    assert "legacy_session=" in r.headers["set-cookie"]
    assert client.get("/api/me").status_code == 401


def test_file_email_sender(tmp_path):
    d = tmp_path / "box"
    FileEmailSender(d).send("a@example.com", "subj", "body")
    (f,) = list(d.iterdir())
    assert re.fullmatch(r"\d{8}T\d{6}\d{6}Z-[0-9a-f]{8}\.json", f.name)
    assert json.loads(f.read_text()) == {"to": "a@example.com", "subject": "subj", "body": "body"}


def test_settings_accept_comma_separated_env(monkeypatch):
    monkeypatch.setenv("ADMIN_EMAILS", "a@x.com, b@y.com")
    monkeypatch.setenv("ALLOWED_ORIGINS", "http://a.test,http://b.test")
    s = Settings(_env_file=None)
    assert s.admin_emails == ["a@x.com", "b@y.com"]
    assert s.allowed_origins == ["http://a.test", "http://b.test"]
    monkeypatch.setenv("ADMIN_EMAILS", '["c@z.com"]')
    assert Settings(_env_file=None).admin_emails == ["c@z.com"]


def test_consume_token_atomic_single_success(session):
    raw = tokens.issue_token(session, "a@example.com")
    assert tokens.consume_token(session, raw) == "a@example.com"
    with pytest.raises(tokens.InvalidToken):
        tokens.consume_token(session, raw)


def test_verify_twice_same_new_email_one_account(client, outbox, session, monkeypatch):
    _login(client, outbox)
    real = tokens.utcnow
    monkeypatch.setattr(tokens, "utcnow", lambda: real() + timedelta(minutes=2))
    client.cookies.clear()
    _login(client, outbox)
    assert session.query(Account).count() == 1


def test_cors_uses_settings_and_credentials(client):
    r = client.options(
        "/api/health",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "GET"},
    )
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert r.headers["access-control-allow-credentials"] == "true"


def test_preview_does_not_consume(client, outbox):
    client.post("/api/auth/request-link", json={"email": "d@example.com"})
    t = _token_from(outbox)
    assert client.get(f"/api/auth/preview?token={t}").status_code == 200
    assert client.get(f"/api/auth/preview?token={t}").status_code == 200
    assert _verify(client, t).status_code == 200


def test_preview_invalid_400(client):
    r = client.get("/api/auth/preview?token=nope")
    assert r.status_code == 400
    assert r.json() == {"detail": "link invalid or expired"}


def test_preview_masks_email(client, outbox):
    client.post("/api/auth/request-link", json={"email": "darshan@example.com"})
    r = client.get(f"/api/auth/preview?token={_token_from(outbox)}")
    assert r.json() == {"email_masked": "d***@example.com"}
    client.cookies.clear()
    session_free = Recorder()
    client.app.dependency_overrides[get_email_sender] = lambda: session_free
    client.post("/api/auth/request-link", json={"email": "x@example.com"})
    r = client.get(f"/api/auth/preview?token={_token_from(session_free)}")
    assert r.json() == {"email_masked": "*@example.com"}


def test_verify_post_requires_origin(client, outbox):
    client.post("/api/auth/request-link", json={"email": "a@example.com"})
    r = client.post("/api/auth/verify", json={"token": _token_from(outbox)})
    assert r.status_code == 403
    assert r.json() == {"detail": "bad origin"}


def test_get_verify_gone(client):
    assert client.get("/api/auth/verify?token=x").status_code in (404, 405)


def test_star_origin_rejected(monkeypatch):
    monkeypatch.setenv("ALLOWED_ORIGINS", "*")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
