"""Background outbox sender: one drain per interval, off by default."""

import asyncio
import logging

from fastapi import FastAPI

from app.auth import tokens
from app.auth.email import get_email_sender
from app.config import settings
from app.db import SessionLocal
from app.pilot import invites

log = logging.getLogger("app.worker")


def _drain_once() -> int:
    with SessionLocal() as session:
        try:
            return invites.drain_outbox(session, get_email_sender(), tokens.utcnow())
        except Exception:
            session.rollback()
            raise


async def _loop() -> None:
    while True:
        try:
            await asyncio.to_thread(_drain_once)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - keep the worker alive
            log.exception("invite outbox drain failed")
        await asyncio.sleep(max(settings.invite_worker_interval_seconds, 1))


def start_outbox_worker(app: FastAPI) -> None:
    app.state.outbox_task = asyncio.create_task(_loop())
