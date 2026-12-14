from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[2]
BACKEND_ROOT = Path(__file__).resolve().parents[1]

DEFAULT_SQLITE_PATH = (
    Path("/tmp/housekeeping.db")
    if os.environ.get("VERCEL")
    else BACKEND_ROOT / "housekeeping.db"
)
DEFAULT_SQLITE_URL = f"sqlite:///{DEFAULT_SQLITE_PATH.as_posix()}"


def _resolve_env_files() -> tuple[str, ...]:
    candidates = [
        PROJECT_ROOT / ".env",
        PROJECT_ROOT / ".env.local",
        BACKEND_ROOT / ".env",
        BACKEND_ROOT / ".env.local",
    ]
    return tuple(str(path) for path in candidates if path.exists())


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_resolve_env_files(),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_env: str = Field(default="development", alias="APP_ENV")
    database_url: str = Field(default=DEFAULT_SQLITE_URL, alias="DATABASE_URL")
    direct_url: str = Field(default="", alias="DIRECT_URL")
    neon_branch_id: str = Field(default="", alias="NEON_BRANCH_ID")

    openrouter_api_key: str = Field(default="", alias="OPENROUTER_API_KEY")
    openrouter_model: str = Field(
        default="nvidia/nemotron-3.5-super-vl:free", alias="OPENROUTER_MODEL"
    )
    openrouter_fallback_api_key: str = Field(
        default="", alias="OPENROUTER_FALLBACK_API_KEY"
    )
    openrouter_fallback_model: str = Field(
        default="nvidia/nemotron-3-ultra-550b-a55b:free",
        alias="OPENROUTER_FALLBACK_MODEL",
    )
    openrouter_base_url: str = Field(
        default="https://openrouter.ai/api/v1", alias="OPENROUTER_BASE_URL"
    )
    openrouter_reasoning_enabled: bool = Field(
        default=True, alias="OPENROUTER_REASONING_ENABLED"
    )
    openrouter_use_json_mode: bool = Field(
        default=False, alias="OPENROUTER_USE_JSON_MODE"
    )
    openrouter_timeout_seconds: float = Field(
        default=15.0, alias="OPENROUTER_TIMEOUT_SECONDS"
    )
    ai_confidence_threshold: float = Field(
        default=0.75, alias="AI_CONFIDENCE_THRESHOLD"
    )

    allowed_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173",
        alias="ALLOWED_ORIGINS",
    )

    @property
    def allowed_origins_list(self) -> list[str]:
        return [
            origin.strip()
            for origin in self.allowed_origins.split(",")
            if origin.strip()
        ]

    @property
    def has_primary_ai_key(self) -> bool:
        return bool(self.openrouter_api_key.strip())

    @property
    def has_fallback_ai_key(self) -> bool:
        return bool(self.openrouter_fallback_api_key.strip())


def normalize_database_url(raw_url: str | None) -> tuple[str, dict[str, Any], bool]:
    """
    Normalize a database URL for SQLAlchemy 2.0 + psycopg v3 (or SQLite fallback).

    Returns (sqlalchemy_url, connect_args, is_sqlite).
    Handles Neon pooler flags like `pgbouncer=true` cleanly because libpq/psycopg
    rejects `pgbouncer` as an unrecognized DSN query parameter.
    """
    cleaned = (raw_url or "").strip()
    if not cleaned:
        cleaned = DEFAULT_SQLITE_URL

    if cleaned.startswith("sqlite"):
        return cleaned, {"check_same_thread": False}, True

    if cleaned.startswith("postgres://"):
        cleaned = "postgresql+psycopg://" + cleaned[len("postgres://") :]
    elif cleaned.startswith("postgresql://"):
        cleaned = "postgresql+psycopg://" + cleaned[len("postgresql://") :]

    parsed = urlsplit(cleaned)
    query_pairs = parse_qsl(parsed.query, keep_blank_values=True)

    is_pgbouncer = False
    filtered_pairs: list[tuple[str, str]] = []
    for key, value in query_pairs:
        if key.lower() == "pgbouncer":
            if value.lower() in {"true", "1", "yes"}:
                is_pgbouncer = True
            continue
        filtered_pairs.append((key, value))

    normalized_url = urlunsplit(
        (
            parsed.scheme,
            parsed.netloc,
            parsed.path,
            urlencode(filtered_pairs),
            parsed.fragment,
        )
    )

    connect_args: dict[str, Any] = {}
    if is_pgbouncer and "+psycopg" in parsed.scheme:
        # Disable server-side prepared statements when pooling via Neon PgBouncer.
        connect_args["prepare_threshold"] = None

    return normalized_url, connect_args, False


@lru_cache
def get_settings() -> Settings:
    return Settings()
