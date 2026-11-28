import json
import logging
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


def get_email_sender() -> EmailSender:
    if settings.email_backend == "file":
        return FileEmailSender(settings.email_outbox_dir)
    return ConsoleEmailSender()
