import json
from pathlib import Path
from typing import Annotated, Any, Literal

from pydantic import SecretStr, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parent.parent


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://legacy:legacy@localhost:5432/legacy"
    k_min: int = 5
    secret_key: str = "dev-insecure-change-me"
    public_base_url: str = "http://localhost:3000"
    allowed_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    cookie_secure: bool = False
    email_backend: Literal["console", "file", "smtp"] = "console"
    email_outbox_dir: Path = BACKEND_DIR / ".outbox"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: SecretStr = SecretStr("")
    smtp_from: str = ""
    smtp_starttls: bool = True
    admin_emails: Annotated[list[str], NoDecode] = []
    policy_version: str = "2026-11-v1"
    env: Literal["development", "production"] = "development"
    invite_rate_per_minute: int = 20
    invite_daily_cap: int = 300
    invite_worker_enabled: bool = False
    invite_worker_interval_seconds: int = 60
    login_per_email_per_hour: int = 5
    login_per_ip_per_hour: int = 20
    search_per_ip_per_minute: int = 60
    claim_per_ip_per_10min: int = 20
    vouch_per_ip_per_10min: int = 20
    card_per_ip_per_minute: int = 60

    @field_validator("allowed_origins", "admin_emails", mode="before")
    @classmethod
    def _split_csv(cls, v: Any) -> Any:
        """Accept JSON arrays or comma-separated strings from the environment."""
        if isinstance(v, str):
            v = v.strip()
            if v.startswith("["):
                return json.loads(v)
            v = [p.strip() for p in v.split(",") if p.strip()]
        return v

    @field_validator("allowed_origins")
    @classmethod
    def _no_wildcard_origin(cls, v: list[str]) -> list[str]:
        if "*" in v:
            raise ValueError("allowed_origins must not contain '*'")
        return v


DEV_SECRET = "dev-insecure-change-me"


def production_problems(s: Settings) -> list[str]:
    """Names of settings that are unsafe for a public production deployment."""
    problems: list[str] = []
    if s.secret_key == DEV_SECRET or len(s.secret_key) < 32:
        problems.append("SECRET_KEY")
    if not s.cookie_secure:
        problems.append("COOKIE_SECURE")
    if s.email_backend != "smtp":
        problems.append("EMAIL_BACKEND")
    else:
        if not s.smtp_host:
            problems.append("SMTP_HOST")
        if not s.smtp_from:
            problems.append("SMTP_FROM")
    if not s.admin_emails:
        problems.append("ADMIN_EMAILS")
    if not s.public_base_url.startswith("https://"):
        problems.append("PUBLIC_BASE_URL")
    if s.allowed_origins != [s.public_base_url]:
        problems.append("ALLOWED_ORIGINS")
    if s.k_min < 5:
        problems.append("K_MIN")
    return problems


settings = Settings()
