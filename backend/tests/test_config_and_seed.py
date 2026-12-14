from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import normalize_database_url
from app.models import Room
from app.seed import seed_initial_rooms


def test_normalize_neon_pgbouncer_url() -> None:
    raw = (
        "postgresql://user:pass@ep-example-pooler.aws.neon.tech/neondb"
        "?sslmode=require&channel_binding=require&pgbouncer=true"
    )
    sa_url, connect_args, is_sqlite = normalize_database_url(raw)
    assert not is_sqlite
    assert sa_url.startswith("postgresql+psycopg://")
    assert "pgbouncer" not in sa_url
    assert "sslmode=require" in sa_url
    assert "channel_binding=require" in sa_url
    assert connect_args.get("prepare_threshold") is None


def test_normalize_postgres_direct_and_sqlite_fallback() -> None:
    direct_url, connect_args, is_sqlite = normalize_database_url(
        "postgres://u:p@host.neon.tech/neondb?sslmode=require"
    )
    assert not is_sqlite
    assert direct_url == "postgresql+psycopg://u:p@host.neon.tech/neondb?sslmode=require"
    assert connect_args == {}

    sqlite_url, sqlite_args, sqlite_flag = normalize_database_url("")
    assert sqlite_flag
    assert sqlite_url.startswith("sqlite:///")
    assert sqlite_args == {"check_same_thread": False}


def test_seed_creates_10_rooms_including_101_102_103_idempotently(test_db_session: Session) -> None:
    rooms = list(test_db_session.scalars(select(Room).order_by(Room.room_number.asc())).all())
    assert len(rooms) == 10
    room_numbers = {r.room_number for r in rooms}
    assert {"101", "102", "103"}.issubset(room_numbers)

    # Calling seed again must not duplicate rooms
    added = seed_initial_rooms(test_db_session)
    assert added == 0
    count = test_db_session.scalar(select(func.count()).select_from(Room))
    assert count == 10


def test_health_endpoint(client) -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert body["database_connected"] is True
    assert body["room_count"] == 10
    assert body["ai_configured"] is True
    assert body["primary_model"] == "nvidia/nemotron-3.5-super-vl:free"
