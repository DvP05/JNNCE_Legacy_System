import hashlib
import hmac
import re

from app.config import settings

_USN_RE = re.compile(r"^[1-4][A-Z]{2}\d{2}[A-Z]{2,3}\d{3}$")


def normalize_usn(raw: str) -> str:
    return "".join(raw.split()).upper()


def is_valid_usn(usn: str) -> bool:
    return _USN_RE.fullmatch(usn) is not None


def usn_hmac(usn: str) -> str:
    return hmac.new(
        settings.secret_key.encode(), normalize_usn(usn).encode(), hashlib.sha256
    ).hexdigest()
