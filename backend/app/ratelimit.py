"""In-process sliding-window rate limiter (single-process pilot deployment)."""

import threading
import time
from collections import defaultdict, deque
from collections.abc import Callable

from fastapi import Depends, HTTPException, Request

from app.config import settings

TOO_MANY = "Too many requests. Try again in a few minutes."


class RateLimiter:
    def __init__(self, limit: int, window_seconds: int) -> None:
        self.limit = limit
        self.window = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()
        self._last_sweep = time.monotonic()

    def _sweep(self, now: float) -> None:
        """Drop keys whose hits have all expired, so memory stays bounded."""
        for k in [k for k, q in self._hits.items() if not q or now - q[-1] >= self.window]:
            del self._hits[k]
        self._last_sweep = now

    def hit(self, key: str) -> bool:
        """Record a request; False when `key` is over its limit."""
        now = time.monotonic()
        with self._lock:
            if now - self._last_sweep >= self.window:
                self._sweep(now)
            q = self._hits[key]
            while q and now - q[0] >= self.window:
                q.popleft()
            if len(q) >= self.limit:
                return False
            q.append(now)
            return True

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def client_ip(request: Request) -> str:
    """The peer address. X-Forwarded-For is never parsed here (clients control it);
    behind a proxy, run uvicorn with --proxy-headers so the peer is already rewritten."""
    return request.client.host if request.client else "unknown"


def enforce(limiter: RateLimiter, key: str) -> None:
    if not limiter.hit(key):
        raise HTTPException(status_code=429, detail=TOO_MANY)


def rate_limited(limiter: RateLimiter, key: Callable[[Request], str]):
    def dependency(request: Request) -> None:
        enforce(limiter, key(request))

    return Depends(dependency)


LOGIN_PER_EMAIL = RateLimiter(settings.login_per_email_per_hour, 3600)
LOGIN_PER_IP = RateLimiter(settings.login_per_ip_per_hour, 3600)
SEARCH_PER_IP = RateLimiter(settings.search_per_ip_per_minute, 60)
CLAIM_PER_IP = RateLimiter(settings.claim_per_ip_per_10min, 600)
VOUCH_PER_IP = RateLimiter(settings.vouch_per_ip_per_10min, 600)
CARD_PER_IP = RateLimiter(settings.card_per_ip_per_minute, 60)
ALL_LIMITERS = [
    LOGIN_PER_EMAIL,
    LOGIN_PER_IP,
    SEARCH_PER_IP,
    CLAIM_PER_IP,
    VOUCH_PER_IP,
    CARD_PER_IP,
]
