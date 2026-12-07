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


settings = Settings()
