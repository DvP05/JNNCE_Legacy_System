# Backend

## Local database

Postgres 16 with pgvector, databases `legacy` and `legacy_test` (user/password `legacy`).

Without Docker (uses the binaries bundled with the `pgserver` dev dependency; data in `<repo>/.pgdata`):

    uv run python scripts/dev_db.py start    # also: stop | status

With Docker: `docker compose up -d db` from the repo root.

Run tests: `uv run pytest -v`. Override URLs with `DATABASE_URL` / `TEST_DATABASE_URL`.

Full run-from-scratch steps (migrate, seed, serve, evaluate) are in the root README under "Getting started". Use `python -m` forms (e.g. `uv run python -m alembic upgrade head`) because `.exe` shims may be blocked on Windows.
