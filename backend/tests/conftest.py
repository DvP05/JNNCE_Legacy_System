import os
import re
from pathlib import Path
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.auth.email import get_email_sender
from app.db import get_session
from app.main import create_app

BACKEND_DIR = Path(__file__).resolve().parent.parent

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://legacy:legacy@localhost:5432/legacy_test",
)

test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)


@pytest.fixture(scope="session", autouse=True)
def _migrated_schema() -> None:
    """Build the schema once per test session via `alembic upgrade head` on the test DB."""
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL.replace("%", "%%"))
    command.upgrade(cfg, "head")


@pytest.fixture
def session() -> Iterator[Session]:
    with Session(test_engine) as s:
        yield s
        s.rollback()
        tables = s.execute(
            text(
                "SELECT tablename FROM pg_tables "
                "WHERE schemaname = 'public' AND tablename <> 'alembic_version'"
            )
        ).scalars().all()
        if tables:
            names = ", ".join(f'"{t}"' for t in tables)
            s.execute(text(f"TRUNCATE {names} RESTART IDENTITY CASCADE"))
        s.commit()


@pytest.fixture
def client(session: Session) -> Iterator[TestClient]:
    app = create_app()
    app.dependency_overrides[get_session] = lambda: session
    with TestClient(app) as c:
        yield c


class Recorder:
    def __init__(self) -> None:
        self.sent: list[tuple[str, str, str]] = []

    def send(self, to: str, subject: str, body: str) -> None:
        self.sent.append((to, subject, body))


def token_from(rec: Recorder) -> str:
    m = re.search(r"/auth/verify#token=([\w-]+)", rec.sent[-1][2])
    assert m
    return m.group(1)


ORIGIN = {"Origin": "http://localhost:3000"}


def sign_in(c: TestClient, rec: Recorder, email: str) -> None:
    """Real request-link -> verify flow; leaves the session cookie on `c`."""
    c.post("/api/auth/request-link", json={"email": email})
    r = c.post("/api/auth/verify", json={"token": token_from(rec)}, headers=ORIGIN)
    assert r.status_code == 200


@pytest.fixture
def make_member_client(client: TestClient):
    """Factory: a fresh TestClient on the same app/session, signed in as `email`."""
    made: list[TestClient] = []

    def factory(email: str) -> TestClient:
        rec = Recorder()
        client.app.dependency_overrides[get_email_sender] = lambda: rec
        c = TestClient(client.app, headers=ORIGIN)
        c.__enter__()
        made.append(c)
        sign_in(c, rec, email)
        return c

    yield factory
    for c in made:
        c.__exit__(None, None, None)


@pytest.fixture
def member_client(make_member_client) -> TestClient:
    return make_member_client("member@example.com")


def attach_account(session: Session, person, email: str) -> TestClient:
    """Sign in (real flow) as a new account and attach it to an existing Person (e.g. seed)."""
    from app.models import Account

    app = create_app()
    app.dependency_overrides[get_session] = lambda: session
    rec = Recorder()
    app.dependency_overrides[get_email_sender] = lambda: rec
    c = TestClient(app, headers=ORIGIN)
    c.__enter__()
    sign_in(c, rec, email)
    acct = session.query(Account).filter(Account.email == email.strip().lower()).one()
    acct.person_id = person.id
    session.commit()
    return c


@pytest.fixture(autouse=True)
def _reset_rate_limiters() -> None:
    from app import ratelimit

    for limiter in ratelimit.ALL_LIMITERS:
        limiter.reset()
