from __future__ import annotations

from collections.abc import Generator
from typing import Any

from sqlalchemy import Engine, create_engine, event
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


def create_tables(target_engine: Engine | None = None) -> None:
    from . import models  # noqa: F401

    Base.metadata.create_all(bind=target_engine or engine)
