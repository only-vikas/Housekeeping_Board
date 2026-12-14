from __future__ import annotations

import os
from pathlib import Path
from typing import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

# Ensure unit/integration tests stay strictly isolated from remote Neon DB
os.environ.setdefault("APP_ENV", "test")

from app.config import Settings
from app.database import Base, get_db
from app.main import create_app
from app.seed import seed_initial_rooms


@pytest.fixture()
def test_db_session(tmp_path: Path) -> Generator[Session, None, None]:
    db_file = tmp_path / "test_housekeeping.db"
    engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
    )

    db = TestingSessionLocal()
    seed_initial_rooms(db)
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture()
def client(test_db_session: Session, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    app = create_app()

    def _override_get_db():
        yield test_db_session

    app.dependency_overrides[get_db] = _override_get_db

    # Ensure deterministic AI test settings regardless of local .env
    test_settings = Settings(
        APP_ENV="test",
        DATABASE_URL="sqlite:///./unused_in_tests.db",
        OPENROUTER_API_KEY="test-primary-key",
        OPENROUTER_MODEL="nvidia/nemotron-3.5-super-vl:free",
        OPENROUTER_FALLBACK_API_KEY="test-fallback-key",
        OPENROUTER_FALLBACK_MODEL="nvidia/nemotron-3-ultra-550b-a55b:free",
        OPENROUTER_BASE_URL="https://openrouter.ai/api/v1",
        OPENROUTER_REASONING_ENABLED=True,
        OPENROUTER_USE_JSON_MODE=False,
        OPENROUTER_TIMEOUT_SECONDS=5.0,
        AI_CONFIDENCE_THRESHOLD=0.75,
    )
    monkeypatch.setattr("app.services.ai_service.get_settings", lambda: test_settings)
    monkeypatch.setattr("app.routers.health.get_settings", lambda: test_settings)

    with TestClient(app, raise_server_exceptions=False) as test_client:
        # Clear overrides only after test
        yield test_client
    app.dependency_overrides.clear()
