import json
import logging
import smtplib
import ssl
from email.message import EmailMessage
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from typing import Protocol

from app.config import settings

log = logging.getLogger("app.email")


class EmailSender(Protocol):
    def send(self, to: str, subject: str, body: str) -> None: ...


class ConsoleEmailSender:
    def send(self, to: str, subject: str, body: str) -> None:
        log.info("EMAIL to=%s subject=%s\n%s", to, subject, body)


class FileEmailSender:
    def __init__(self, outbox_dir: Path) -> None:
        self.outbox_dir = Path(outbox_dir)

    def send(self, to: str, subject: str, body: str) -> None:
        self.outbox_dir.mkdir(parents=True, exist_ok=True)
        ts = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
        name = f"{ts}-{sha256(to.encode()).hexdigest()[:8]}.json"
        (self.outbox_dir / name).write_text(
            json.dumps({"to": to, "subject": subject, "body": body}), encoding="utf-8"
        )


class SmtpEmailSender:
    def __init__(
        self,
        host: str,
        port: int,
        username: str,
        password: str,
        from_addr: str,
        starttls: bool,
    ) -> None:
        self.host = host
        self.port = port
        self.username = username
        self._password = password
        self.from_addr = from_addr
        self.starttls = starttls

    def send(self, to: str, subject: str, body: str) -> None:
        msg = EmailMessage()
        msg["From"] = self.from_addr
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)
        try:
            with smtplib.SMTP(self.host, self.port, timeout=10) as s:
                s.ehlo()
                if self.starttls:
                    s.starttls(context=ssl.create_default_context())
                    s.ehlo()
                if self.username:
                    s.login(self.username, self._password)
                s.send_message(msg)
        except Exception as exc:
            # Never log the body, password or full address.
            log.error(
                "SMTP send failed: %s (recipient domain %s)",
                type(exc).__name__,
                to.rpartition("@")[2],
            )
            raise


def get_email_sender() -> EmailSender:
    if settings.email_backend == "smtp":
        return SmtpEmailSender(
            settings.smtp_host,
            settings.smtp_port,
            settings.smtp_username,
            settings.smtp_password.get_secret_value(),
            settings.smtp_from,
            settings.smtp_starttls,
        )
    if settings.email_backend == "file":
        return FileEmailSender(settings.email_outbox_dir)
    return ConsoleEmailSender()
