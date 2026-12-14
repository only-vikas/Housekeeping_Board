from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, event, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from .config import get_settings, normalize_database_url


class Base(DeclarativeBase):
    pass


def build_engine(raw_url: str | None = None) -> tuple[Engine, bool]:
    settings = get_settings()
    target_url = raw_url if raw_url is not None else settings.database_url
    sa_url, connect_args, is_sqlite = normalize_database_url(target_url)

    engine_kwargs: dict[str, Any] = {
        "connect_args": connect_args,
        "future": True,
    }
    if not is_sqlite:
        engine_kwargs["pool_pre_ping"] = True
        engine_kwargs["pool_recycle"] = 300

    created_engine = create_engine(sa_url, **engine_kwargs)

    if is_sqlite:
        @event.listens_for(created_engine, "connect")
        def _set_sqlite_pragma(dbapi_connection: Any, _connection_record: Any) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return created_engine, is_sqlite


engine, IS_SQLITE = build_engine()
SessionLocal = sessionmaker(
    bind=engine,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def ensure_schema_columns(target_engine: Engine) -> set[str]:
    """
    Idempotently add newly introduced columns on existing databases (e.g. Neon Postgres)
    where Base.metadata.create_all() skips existing tables.
    Returns the set of column names added during this call.
    """
    added: set[str] = set()
    inspector = inspect(target_engine)
    if not inspector.has_table("rooms"):
        return added

    existing_cols = {col["name"] for col in inspector.get_columns("rooms")}
    is_sqlite = target_engine.dialect.name == "sqlite"
    ts_type = "DATETIME" if is_sqlite else "TIMESTAMP WITH TIME ZONE"

    migrations: list[tuple[str, str]] = [
        ("arriving_today", "BOOLEAN NOT NULL DEFAULT FALSE"),
        ("next_arrival_at", ts_type),
        ("next_guest_name", "VARCHAR(120)"),
    ]

    with target_engine.begin() as conn:
        for col_name, col_type in migrations:
            if col_name not in existing_cols:
                conn.execute(text(f"ALTER TABLE rooms ADD COLUMN {col_name} {col_type}"))
                added.add(col_name)

    return added


def create_tables(target_engine: Engine | None = None) -> set[str]:
    from . import models  # noqa: F401

    active_engine = target_engine or engine
    Base.metadata.create_all(bind=active_engine)
    return ensure_schema_columns(active_engine)
