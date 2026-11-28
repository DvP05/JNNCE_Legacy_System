from itsdangerous import BadSignature, URLSafeTimedSerializer

from app.config import settings

COOKIE_NAME = "legacy_session"
MAX_AGE = 30 * 24 * 3600


def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(settings.secret_key, salt="session")


def encode(account_id: int) -> str:
    return _serializer().dumps({"aid": account_id})


def decode(cookie: str) -> int | None:
    try:
        data = _serializer().loads(cookie, max_age=MAX_AGE)
    except BadSignature:  # includes SignatureExpired
        return None
    aid = data.get("aid") if isinstance(data, dict) else None
    return aid if isinstance(aid, int) else None
