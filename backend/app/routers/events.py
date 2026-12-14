from __future__ import annotations

import json
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import BookingEvent
from ..schemas import (
    BookingEventBatchOut,
    BookingEventIn,
    BookingEventResultOut,
)
from ..services import room_service

router = APIRouter(prefix="/api/booking-events", tags=["booking-events"])


def _parse_jsonl_lines(text_body: str) -> tuple[list[BookingEventIn], list[str]]:
    parsed: list[BookingEventIn] = []
    errors: list[str] = []
    for idx, line in enumerate(text_body.splitlines(), start=1):
        stripped = line.strip()
        if not stripped:
            continue
        try:
            obj = json.loads(stripped)
            parsed.append(BookingEventIn.model_validate(obj))
        except (json.JSONDecodeError, ValidationError) as exc:
            errors.append(f"Line {idx}: invalid booking event ({exc})")
    return parsed, errors


@router.post("", response_model=BookingEventBatchOut)
async def ingest_booking_events(
    request: Request,
    db: Session = Depends(get_db),
) -> BookingEventBatchOut:
    raw_bytes = await request.body()
    raw_text = raw_bytes.decode("utf-8", errors="replace").strip()
    if not raw_text:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Request body cannot be empty. Provide JSON event(s) or JSONL lines.",
        )

    events: list[BookingEventIn] = []
    parse_errors: list[str] = []

    try:
        payload: Any = json.loads(raw_text)
        if isinstance(payload, dict) and ("events" in payload or "jsonl" in payload):
            if payload.get("jsonl"):
                jsonl_events, jsonl_errors = _parse_jsonl_lines(str(payload["jsonl"]))
                events.extend(jsonl_events)
                parse_errors.extend(jsonl_errors)
            if payload.get("events"):
                for idx, item in enumerate(payload["events"], start=1):
                    try:
                        events.append(BookingEventIn.model_validate(item))
                    except ValidationError as exc:
                        parse_errors.append(f"Event {idx}: invalid booking event ({exc})")
        elif isinstance(payload, list):
            for idx, item in enumerate(payload, start=1):
                try:
                    events.append(BookingEventIn.model_validate(item))
                except ValidationError as exc:
                    parse_errors.append(f"Event {idx}: invalid booking event ({exc})")
        elif isinstance(payload, dict):
            events.append(BookingEventIn.model_validate(payload))
        else:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Unsupported JSON payload shape for booking events.",
            )
    except json.JSONDecodeError:
        events, parse_errors = _parse_jsonl_lines(raw_text)

    if not events and parse_errors:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="; ".join(parse_errors),
        )

    return room_service.ingest_booking_events(db, events, parse_errors=parse_errors)


@router.get("", response_model=list[BookingEventResultOut])
def list_booking_events(db: Session = Depends(get_db)) -> list[BookingEventResultOut]:
    rows = list(
        db.scalars(
            select(BookingEvent)
            .order_by(BookingEvent.received_at.desc())
            .limit(50)
        ).all()
    )
    return [
        BookingEventResultOut(
            event_id=r.event_id,
            type=r.event_type,
            room=r.room_number,
            occurred_at=r.occurred_at,
            outcome=r.outcome,
            detail=r.detail,
        )
        for r in rows
    ]
