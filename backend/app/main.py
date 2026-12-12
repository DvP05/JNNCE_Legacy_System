import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth.routes import router as auth_router
from app.claims.routes import router as claims_router
from app.config import production_problems, settings
from app.db import get_session
from app.explainers.routes import router as explainers_router
from app.growth.card_routes import me_router as card_me_router
from app.growth.card_routes import router as card_router
from app.growth.letter_routes import router as letter_router
from app.path.routes import me_router as path_me_router
from app.path.routes import router as path_router
from app.pathway.routes import router as pathway_router
from app.pilot.erase_routes import router as erase_router
from app.pilot.import_routes import router as import_router
from app.pilot.invite_routes import router as invite_router
from app.pilot.stats_routes import router as stats_router
from app.proctor.import_routes import router as proctor_import_router
from app.proctor.routes import router as proctor_router
from app.proctor.routes import staff_router as proctor_staff_router
from app.profile.routes import router as profile_router
from app.explore.routes import router as explore_router
from app.search.routes import router as search_router
from app.trust.routes import router as trust_router
from app.security import OriginGuardMiddleware
from app.twins.routes import router as twins_router


def create_app() -> FastAPI:
    if settings.env == "production":
        problems = production_problems(settings)
        if problems:
            raise RuntimeError("Refusing to start in production: " + ", ".join(problems))
    if settings.email_backend == "smtp" and not (
        settings.smtp_host and settings.smtp_from
    ):
        raise RuntimeError("SMTP email backend needs SMTP_HOST and SMTP_FROM")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        task = None
        if settings.invite_worker_enabled:
            from app.pilot import worker

            worker.start_outbox_worker(app)
            task = getattr(app.state, "outbox_task", None)
        try:
            yield
        finally:
            if task is not None:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass

    app = FastAPI(title="JNNCE Legacy System", lifespan=lifespan)
    if settings.secret_key == "dev-insecure-change-me":
        logging.getLogger("app").warning(
            "SECRET_KEY is the insecure dev default; set SECRET_KEY before deploying"
        )
    if settings.email_backend == "console" and settings.cookie_secure:
        logging.getLogger("app").warning(
            "email_backend=console with cookie_secure=True: sign-in links will be written to logs"
        )
    app.add_middleware(OriginGuardMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health(session: Session = Depends(get_session)) -> dict[str, str]:
        session.execute(text("SELECT 1"))
        return {"status": "ok", "db": "ok"}

    app.include_router(pathway_router)
    app.include_router(path_router)
    app.include_router(path_me_router)
    app.include_router(twins_router)
    app.include_router(auth_router)
    app.include_router(profile_router)
    app.include_router(trust_router)
    app.include_router(claims_router)
    app.include_router(explainers_router)
    app.include_router(search_router)
    app.include_router(explore_router)
    app.include_router(import_router)
    app.include_router(invite_router)
    app.include_router(erase_router)
    app.include_router(stats_router)
    app.include_router(proctor_router)
    app.include_router(proctor_staff_router)
    app.include_router(proctor_import_router)
    app.include_router(card_router)
    app.include_router(card_me_router)
    app.include_router(letter_router)

    return app


app = create_app()
