"""Local Postgres (with pgvector) via pgserver's bundled binaries.

Usage: uv run python scripts/dev_db.py start | stop | status
"""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

from pgserver._commands import POSTGRES_BIN_PATH

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / ".pgdata"
LOG = DATA / "postgres.log"
PORT = "5432"
USER = PASSWORD = "legacy"
DATABASES = ("legacy", "legacy_test")
EXE = ".exe" if os.name == "nt" else ""


def bin_(name: str) -> str:
    return str(Path(POSTGRES_BIN_PATH) / (name + EXE))


def run(args, check=True, **kw):
    return subprocess.run(args, check=check, capture_output=True, text=True, **kw)


def is_running() -> bool:
    return run([bin_("pg_ctl"), "status", "-D", str(DATA)], check=False).returncode == 0


def psql(db: str, sql: str) -> str:
    env = {**os.environ, "PGPASSWORD": PASSWORD}
    r = run(
        [bin_("psql"), "-h", "localhost", "-p", PORT, "-U", USER, "-d", db,
         "-tA", "-v", "ON_ERROR_STOP=1", "-c", sql],
        env=env,
    )
    return r.stdout.strip()


def init() -> None:
    if (DATA / "PG_VERSION").exists():
        return
    fd, pwfile = tempfile.mkstemp()
    try:
        with os.fdopen(fd, "w") as f:
            f.write(PASSWORD)
        run([bin_("initdb"), "-D", str(DATA), "-U", USER, "--pwfile", pwfile,
             "--auth=scram-sha-256", "-E", "UTF8"])
    finally:
        os.unlink(pwfile)


def start() -> None:
    init()
    if not is_running():
        # Daemon inherits std handles; detach them so we don't hang on pipes.
        subprocess.run([bin_("pg_ctl"), "start", "-D", str(DATA), "-o", f"-p {PORT}",
                        "-l", str(LOG), "-w"], check=True, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            psql("postgres", "SELECT 1")
            break
        except subprocess.CalledProcessError:
            time.sleep(0.5)
    else:
        sys.exit("Postgres did not become ready")
    for db in DATABASES:
        if not psql("postgres", f"SELECT 1 FROM pg_database WHERE datname='{db}'"):
            psql("postgres", f'CREATE DATABASE "{db}"')
        psql(db, "CREATE EXTENSION IF NOT EXISTS vector")
    print(f"Postgres running on localhost:{PORT}; databases: {', '.join(DATABASES)}")


def stop() -> None:
    if is_running():
        run([bin_("pg_ctl"), "stop", "-D", str(DATA), "-m", "fast", "-w"])
    print("stopped")


def status() -> None:
    print("running" if is_running() else "stopped")


if __name__ == "__main__":
    cmds = {"start": start, "stop": stop, "status": status}
    if len(sys.argv) != 2 or sys.argv[1] not in cmds:
        sys.exit("usage: dev_db.py start|stop|status")
    cmds[sys.argv[1]]()
