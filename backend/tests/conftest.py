import os
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session

from app.db import get_session
from app.main import create_app

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL",
    "postgresql+psycopg://legacy:legacy@localhost:5432/legacy_test",
)

test_engine = create_engine(TEST_DATABASE_URL, pool_pre_ping=True)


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
