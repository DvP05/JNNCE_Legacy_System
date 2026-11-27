from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.db import get_session
from app.pathway.routes import router as pathway_router
from app.twins.routes import router as twins_router


def create_app() -> FastAPI:
    app = FastAPI(title="JNNCE Legacy System")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["http://localhost:3000"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health(session: Session = Depends(get_session)) -> dict[str, str]:
        session.execute(text("SELECT 1"))
        return {"status": "ok", "db": "ok"}

    app.include_router(pathway_router)
    app.include_router(twins_router)

    return app


app = create_app()
