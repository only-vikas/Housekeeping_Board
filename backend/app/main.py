from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import get_settings
from .database import SessionLocal, create_tables, get_db
from .routers import ai_requests, events, health, rooms, tasks
from .seed import backfill_arrival_priorities_once, seed_initial_rooms
from .services.room_service import (
    InvalidTransitionError,
    RequestNotFoundError,
    RoomNotFoundError,
    TaskNotFoundError,
)


@asynccontextmanager
async def lifespan(app_instance: FastAPI):
    if get_db not in app_instance.dependency_overrides:
        added_cols = create_tables()
        db = SessionLocal()
        try:
            inserted = seed_initial_rooms(db)
            if inserted == 0 and "arriving_today" in added_cols:
                backfill_arrival_priorities_once(db)
        finally:
            db.close()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="Housekeeping Board API",
        version="1.0.0",
        description="Calm, reliable housekeeping board API with AI guest-request triage.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins_list,
        allow_credentials=True,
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
    app.include_router(events.router)

    return app


app = create_app()
