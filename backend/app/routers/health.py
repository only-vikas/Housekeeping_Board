from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Room
from ..schemas import HealthOut

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthOut)
def health_check(db: Session = Depends(get_db)) -> HealthOut:
    settings = get_settings()
    db_connected = False
    room_count = 0
    backend_name = "unknown"
    try:
        bind = db.get_bind()
        backend_name = bind.dialect.name
        db.execute(text("SELECT 1"))
        db_connected = True
        room_count = db.scalar(select(func.count()).select_from(Room)) or 0
    except Exception:
        db_connected = False

    return HealthOut(
        status="ok" if db_connected else "degraded",
        database_connected=db_connected,
        database_backend=backend_name,
        ai_configured=settings.has_primary_ai_key or settings.has_fallback_ai_key,
        primary_model=settings.openrouter_model,
        fallback_model=settings.openrouter_fallback_model,
        room_count=room_count,
    )
