from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import OperationalError

from .config import PROJECT_ROOT, get_settings
from .database import SessionLocal, create_tables, get_db
from .routers import ai_requests, health, rooms, tasks
from .seed import backfill_arrival_priorities_once, seed_initial_rooms
from .services.room_service import (
    InvalidTransitionError,
    RequestNotFoundError,
    RoomNotFoundError,
    TaskNotFoundError,
)

logger = logging.getLogger(__name__)
FRONTEND_DIST_DIR = PROJECT_ROOT / "frontend" / "dist"


def _init_database_with_retry(attempts: int = 3, delay_seconds: float = 1.5) -> None:
    for attempt in range(1, attempts + 1):
        try:
            added_cols = create_tables()
            db = SessionLocal()
            try:
                inserted = seed_initial_rooms(db)
                if inserted == 0 and "arriving_today" in added_cols:
                    backfill_arrival_priorities_once(db)
            finally:
                db.close()
            return
        except OperationalError as exc:
            if attempt >= attempts:
                logger.error("Database initialization failed after %d attempts: %s", attempts, exc)
                raise
            logger.warning("Database cold-start retry %d/%d: %s", attempt, attempts, exc)
            time.sleep(delay_seconds)


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    if get_db not in app_instance.dependency_overrides:
        try:
            _init_database_with_retry()
        except Exception as exc:
            logger.exception("Startup database initialization deferred: %s", exc)
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Alpha_ Butler API",
        version="1.0.0",
        description="Calm, reliable hotel room operations API with AI guest-request triage.",
        lifespan=lifespan,
    )

    allowed_origins = settings.allowed_origins_list
    app.add_middleware(
        CORSMiddleware,
        allow_origins=allowed_origins,
        allow_credentials="*" not in allowed_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RoomNotFoundError)
    @app.exception_handler(TaskNotFoundError)
    @app.exception_handler(RequestNotFoundError)
    async def handle_not_found(_request: Request, exc: LookupError) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_404_NOT_FOUND,
            content={"detail": str(exc)},
        )

    @app.exception_handler(InvalidTransitionError)
    async def handle_invalid_transition(
        _request: Request, exc: InvalidTransitionError
    ) -> JSONResponse:
        return JSONResponse(
            status_code=status.HTTP_409_CONFLICT,
            content={"detail": str(exc)},
        )

    app.include_router(health.router)
    app.include_router(rooms.router)
    app.include_router(tasks.router)
    app.include_router(ai_requests.router)

    # Optional single-service production fallback: serve built Vite SPA when present
    dist_root = FRONTEND_DIST_DIR.resolve()
    if (dist_root / "index.html").is_file():
        assets_dir = dist_root / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            if full_path.startswith("api/") or full_path == "api":
                raise HTTPException(status_code=404, detail="Not found")
            candidate = (dist_root / full_path).resolve()
            if full_path and candidate.is_file() and dist_root in candidate.parents:
                return FileResponse(str(candidate))
            return FileResponse(str(dist_root / "index.html"))
    else:

        @app.get("/", include_in_schema=False)
        async def root_status():
            return {
                "service": "Alpha_ Butler API",
                "status": "ok",
                "docs": "/docs",
                "health": "/api/health",
            }

    return app


app = create_app()
