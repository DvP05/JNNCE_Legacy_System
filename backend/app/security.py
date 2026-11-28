from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Receive, Scope, Send

from app.auth.session import COOKIE_NAME
from app.config import settings

MUTATING = {"POST", "PATCH", "PUT", "DELETE"}


def _under(path: str, prefix: str) -> bool:
    return path == prefix or path.startswith(prefix + "/")


class OriginGuardMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] != "http"
            or scope["method"] not in MUTATING
            or not _under(scope["path"], "/api")
        ):
            await self.app(scope, receive, send)
            return
        headers = {
            k.decode("latin-1").lower(): v.decode("latin-1")
            for k, v in scope["headers"]
        }
        has_cookie = any(
            part.strip().startswith(f"{COOKIE_NAME}=")
            for part in headers.get("cookie", "").split(";")
        )
        path = scope["path"]
        if has_cookie or _under(path, "/api/me") or path == "/api/auth/verify":
            if headers.get("origin") not in settings.allowed_origins:
                resp = JSONResponse({"detail": "bad origin"}, status_code=403)
                await resp(scope, receive, send)
                return
        await self.app(scope, receive, send)
