import logging
import smtplib

import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.auth.email import SmtpEmailSender, get_email_sender
from app.config import Settings, settings
from app.main import create_app

BODY = "Sign in: http://x/auth/verify#token=SECRET-TOKEN-123"


class FakeSMTP:
    instances: list["FakeSMTP"] = []

    def __init__(self, host, port, timeout=None):
        self.host, self.port, self.timeout = host, port, timeout
        self.calls: list[str] = []
        self.login_args = None
        self.messages = []
        FakeSMTP.instances.append(self)

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False

    def ehlo(self):
        self.calls.append("ehlo")

    def starttls(self, context=None):
        self.calls.append("starttls")
        self.context = context

    def login(self, user, password):
        self.calls.append("login")
        self.login_args = (user, password)

    def send_message(self, msg):
        self.calls.append("send_message")
        self.messages.append(msg)


@pytest.fixture(autouse=True)
def _enable_email_logger(monkeypatch):
    # alembic's fileConfig (run once per test session) disables pre-existing loggers.
    monkeypatch.setattr(logging.getLogger("app.email"), "disabled", False)


@pytest.fixture
def fake_smtp(monkeypatch):
    FakeSMTP.instances = []
    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)
    return FakeSMTP


def test_email_backend_accepts_smtp():
    assert Settings(email_backend="smtp").email_backend == "smtp"
    assert Settings().smtp_port == 587 and Settings().smtp_starttls is True


def test_message_headers_and_body(fake_smtp):
    SmtpEmailSender("mail.example.org", 587, "", "", "noreply@example.org", True).send(
        "a@b.com", "Hi", BODY
    )
    (s,) = fake_smtp.instances
    assert (s.host, s.port, s.timeout) == ("mail.example.org", 587, 10)
    (msg,) = s.messages
    assert msg["From"] == "noreply@example.org"
    assert msg["To"] == "a@b.com"
    assert msg["Subject"] == "Hi"
    assert msg.get_content().strip() == BODY


def test_starttls_and_login_when_configured(fake_smtp):
    SmtpEmailSender("h", 587, "user", "pw", "f@x.org", True).send("a@b.com", "s", BODY)
    s = fake_smtp.instances[0]
    assert s.calls == ["ehlo", "starttls", "ehlo", "login", "send_message"]
    assert s.login_args == ("user", "pw")
    assert s.context is not None


def test_no_starttls_or_login_when_not_configured(fake_smtp):
    SmtpEmailSender("h", 25, "", "", "f@x.org", False).send("a@b.com", "s", BODY)
    assert fake_smtp.instances[0].calls == ["ehlo", "send_message"]


def test_get_email_sender_returns_smtp(monkeypatch):
    monkeypatch.setattr(settings, "email_backend", "smtp")
    monkeypatch.setattr(settings, "smtp_host", "h")
    monkeypatch.setattr(settings, "smtp_from", "f@x.org")
    monkeypatch.setattr(settings, "smtp_password", SecretStr("pw"))
    assert isinstance(get_email_sender(), SmtpEmailSender)


def test_failure_logs_no_body_or_password_and_reraises(monkeypatch, caplog):
    class Boom(FakeSMTP):
        def send_message(self, msg):
            raise smtplib.SMTPException("boom")

    monkeypatch.setattr(smtplib, "SMTP", Boom)
    caplog.set_level(logging.DEBUG)
    with pytest.raises(smtplib.SMTPException):
        SmtpEmailSender("h", 587, "user", "hunter2", "f@x.org", True).send(
            "a@b.com", "s", BODY
        )
    assert "SECRET-TOKEN-123" not in caplog.text
    assert "hunter2" not in caplog.text
    assert "SMTPException" in caplog.text and "b.com" in caplog.text
    assert "a@b.com" not in caplog.text


def test_success_logs_no_body(fake_smtp, caplog):
    caplog.set_level(logging.DEBUG)
    SmtpEmailSender("h", 587, "u", "pw", "f@x.org", True).send("a@b.com", "s", BODY)
    assert "SECRET-TOKEN-123" not in caplog.text


@pytest.mark.parametrize("host,frm", [("", "f@x.org"), ("h", ""), ("", "")])
def test_startup_requires_host_and_from(monkeypatch, host, frm):
    monkeypatch.setattr(settings, "email_backend", "smtp")
    monkeypatch.setattr(settings, "smtp_host", host)
    monkeypatch.setattr(settings, "smtp_from", frm)
    with pytest.raises(
        RuntimeError, match="SMTP email backend needs SMTP_HOST and SMTP_FROM"
    ):
        create_app()


def test_request_link_stays_202_when_send_fails(client: TestClient, session):
    from app.auth.email import get_email_sender as dep

    class Failing:
        def send(self, to, subject, body):
            raise smtplib.SMTPException("down")

    client.app.dependency_overrides[dep] = lambda: Failing()
    r = client.post("/api/auth/request-link", json={"email": "member@example.org"})
    assert r.status_code == 202
    assert r.json() == {"status": "sent"}
