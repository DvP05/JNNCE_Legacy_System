from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://legacy:legacy@localhost:5432/legacy"
    k_min: int = 5
    secret_key: str = "dev-insecure-change-me"
    public_base_url: str = "http://localhost:3000"
    allowed_origins: list[str] = ["http://localhost:3000"]
    cookie_secure: bool = False
    email_backend: Literal["console", "file"] = "console"
    email_outbox_dir: Path = BACKEND_DIR / ".outbox"
    admin_emails: list[str] = []
    policy_version: str = "2026-11-v1"


settings = Settings()
