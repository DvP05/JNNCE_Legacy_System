import pytest

import app.config
import app.seed
from app.config import Settings, production_problems
from app.main import create_app

GOOD = dict(
    env="production", secret_key="x" * 40, cookie_secure=True, email_backend="smtp",
    smtp_host="smtp.jnnce.ac.in", smtp_from="legacy@jnnce.ac.in",
    admin_emails=["tpo@jnnce.ac.in"], public_base_url="https://legacy.jnnce.ac.in",
    allowed_origins=["https://legacy.jnnce.ac.in"],
)


def test_dev_defaults_fail_in_production():
    problems = production_problems(Settings(env="production"))
    assert {"SECRET_KEY", "COOKIE_SECURE", "EMAIL_BACKEND", "ADMIN_EMAILS", "PUBLIC_BASE_URL"} <= set(problems)


def test_good_production_settings_pass():
    assert production_problems(Settings(**GOOD)) == []


def test_short_secret_and_origin_mismatch_flagged():
    problems = production_problems(Settings(**{**GOOD, "secret_key": "short", "allowed_origins": ["https://evil.example"]}))
    assert "SECRET_KEY" in problems and "ALLOWED_ORIGINS" in problems


def test_smtp_without_host_flagged():
    problems = production_problems(Settings(**{**GOOD, "smtp_host": "", "smtp_from": ""}))
    assert "SMTP_HOST" in problems and "SMTP_FROM" in problems


def test_development_has_no_problems_enforced_by_default():
    assert Settings().env == "development"


def test_create_app_refuses_bad_production(monkeypatch):
    monkeypatch.setattr(app.config.settings, "env", "production")
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        create_app()


def test_seed_refuses_in_production(monkeypatch):
    monkeypatch.setattr(app.config.settings, "env", "production")
    with pytest.raises(SystemExit):
        app.seed.main()


def test_low_k_min_flagged_in_production():
    assert "K_MIN" in production_problems(Settings(**{**GOOD, "k_min": 4}))
    assert "K_MIN" not in production_problems(Settings(**{**GOOD, "k_min": 5}))
