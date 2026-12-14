from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any, Optional

import httpx
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings, get_settings
from ..models import GuestRequest, Room, Task
from ..schemas import (
    GuestRequestIn,
    GuestRequestOut,
    GuestRequestResolveIn,
    ProposedAction,
)
from .room_service import InvalidTransitionError, RequestNotFoundError, RoomNotFoundError, utcnow


class _LLMExtraction(BaseModel):
    room_number: Optional[str] = None
    confidence: float = Field(default=0.0, ge=0.0, le=1.0)
    needs_review: bool = False
    off_topic: bool = False
    review_reason: Optional[str] = None
    items: list[ProposedAction] = Field(default_factory=list)


_HOTEL_KEYWORDS = re.compile(
    r"\b("
    r"room|rm|suite|floor|towel|towels|pillow|pillows|blanket|blankets|sheet|sheets|"
    r"bed|bedding|clean|cleaning|housekeep|housekeeping|maid|soap|shampoo|conditioner|"
    r"lotion|toilet|tissue|bathroom|shower|bath|water|bottle|bottles|ice|coffee|tea|"
    r"espresso|kettle|robe|robes|slipper|slippers|iron|board|hanger|hangers|trash|"
    r"garbage|bin|ac|air|heat|heater|thermostat|wifi|wi-fi|internet|tv|remote|key|"
    r"keycard|door|lock|noise|noisy|quiet|disturb|dnd|skip|check|checkout|checkin|"
    r"stay|guest|luggage|bag|bags|light|lights|lamp|bulb|fridge|minibar|laundry|"
    r"stain|spill|broken|leak|leaking|fix|repair|maintenance|amenities|amenity|"
    r"toothbrush|toothpaste|razor|crib|extra|fresh|replace|replenish|vacant|occupied|dirty|ready"
    r")\b",
    re.IGNORECASE,
)

_OFF_TOPIC_PATTERNS = re.compile(
    r"("
    r"\bcapital\s+(?:city\s+)?of\b|"
    r"\bwho\s+(?:is|was)\s+(?:the\s+)?(?:president|prime\s+minister|king|queen|ceo|founder|inventor)\b|"
    r"\bwho\s+(?:wrote|painted|discovered|invented)\b|"
    r"\bpopulation\s+of\b|"
    r"\bweather\s+(?:in|for|like)\b|"
    r"\bwrite\s+(?:a|me)?\s*(?:python|javascript|java|code|program|script|essay|poem|story|song)\b|"
    r"\btranslate\b|"
    r"\bsolve\b|"
    r"\bexplain\b|"
    r"\bdefine\b|"
    r"\bhistory\s+of\b|"
    r"\btell\s+me\s+about\b|"
    r"\bhow\s+(?:far|tall|deep|old|many)\s+(?:is|are)\b|"
    r"\brecipe\s+for\b|"
    r"\bstock\s+price\b|"
    r"\btell\s+me\s+a\s+joke\b|"
    r"\bhow\s+many\s+(?:planets|continents|countries|oceans)\b|"
    r"\bwhat\s+is\s+\d+\s*[+\-*/^]\s*\d+"
    r")",
    re.IGNORECASE,
)

_OFF_TOPIC_MESSAGE = (
    "Ignored off-topic query. This assistant only handles hotel, room, and "
    "housekeeping requests for this property — please ask questions only regarding this hotel."
)


def _is_clearly_off_topic(raw_text: str) -> bool:
    if _HOTEL_KEYWORDS.search(raw_text):
        return False
    return bool(_OFF_TOPIC_PATTERNS.search(raw_text))


def _extract_explicit_room_mentions(raw_text: str) -> list[str]:
    """Extract room numbers explicitly written in the message (e.g. 'room 208', '#101', '208')."""
    found: list[str] = []
    for match in re.finditer(r"\b(?:room|rm|#)\s*([1-9]\d{1,3})\b", raw_text, re.IGNORECASE):
        val = match.group(1)
        if val not in found:
            found.append(val)

    # Also catch standalone 3-digit room numbers (e.g. '101', '208') not tied to times or units
    for match in re.finditer(
        r"(?<![:\d$])\b([1-9]\d{2})\b(?!\s*(?:am|pm|ml|g|kg|km|m|ft|min|mins|sec|hrs|hours|%|:))",
        raw_text,
        re.IGNORECASE,
    ):
        val = match.group(1)
        if val not in found:
            found.append(val)

    return found


@dataclass
class _ProviderAttempt:
    ok: bool
    extraction: Optional[_LLMExtraction] = None
    model_used: Optional[str] = None
    raw_output: Optional[str] = None
    error: Optional[str] = None


def _strip_reasoning_and_extract_json(raw_content: str) -> str:
    """Remove <think>...</think> tags and code fences, then extract the first JSON object."""
    cleaned = re.sub(r"<think>.*?</think>", "", raw_content, flags=re.DOTALL | re.IGNORECASE).strip()
    fence_match = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()

    start = cleaned.find("{")
    if start == -1:
        raise ValueError("No JSON object found in model output.")

    depth = 0
    in_string = False
    escape = False
    for idx in range(start, len(cleaned)):
        ch = cleaned[idx]
        if in_string:
            if escape:
                escape = False
            elif ch == "\\":
                escape = True
            elif ch == '"':
                in_string = False
        else:
            if ch == '"':
                in_string = True
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    return cleaned[start : idx + 1]

    raise ValueError("Unterminated JSON object in model output.")


def _parse_llm_payload(raw_content: str) -> _LLMExtraction:
    json_blob = _strip_reasoning_and_extract_json(raw_content)
    data = json.loads(json_blob)
    if isinstance(data, dict) and data.get("room_number") is not None:
        data["room_number"] = str(data["room_number"]).strip() or None
    return _LLMExtraction.model_validate(data)


def _build_messages(raw_text: str, room_hint: Optional[str], rooms: list[Room]) -> list[dict[str, str]]:
    rooms_catalog = "\n".join(
        f"- Room {r.room_number}: status={r.status}, type={r.room_type}"
        + (f", guest={r.guest_name}" if r.guest_name else "")
        for r in rooms
    )
    hint_line = f"Selected room hint from UI: {room_hint}" if room_hint else "Selected room hint from UI: none"

    system_prompt = (
        "You are a careful hotel housekeeping triage assistant. "
        "Your job is to convert a guest message into structured housekeeping actions or notes for a specific hotel room.\n\n"
        "STRICT RULES:\n"
        "1. DOMAIN SCOPE (HOTEL & HOUSEKEEPING ONLY): You ONLY handle hotel room housekeeping, amenities, maintenance, and stay preferences for this hotel. "
        "If the message is an off-topic or general-knowledge question (such as 'What is the capital city of Japan?', trivia, math, coding, weather, recipes, or news), "
        "DO NOT answer the question and DO NOT create any items. Set off_topic=true, room_number=null, confidence=0.0, needs_review=false, items=[], "
        "and review_reason='Ignored off-topic query. Please ask only hotel and room-related requests for this hotel.'\n"
        "2. NEVER invent or guess a room number. Only use a room_number that explicitly appears in the message or matches the provided UI room hint AND exists in the Known Rooms list.\n"
        "3. If a room number mentioned in the message does not exist in Known Rooms, or conflicts with the UI room hint, or multiple rooms are mentioned ambiguously, "
        "set needs_review=true, confidence <= 0.5, and explain the mismatch/ambiguity in review_reason.\n"
        "4. If the message is gibberish, contradictory, unsafe, or too vague to act on safely, set needs_review=true, confidence <= 0.5, and explain why in review_reason.\n"
        "5. Split multi-part requests cleanly into concise, actionable items:\n"
        "   - Use kind='guest_request' for item deliveries or guest service requests (e.g. 'Deliver extra towels', 'Bring extra pillows').\n"
        "   - Use kind='note' for instructions or preferences that do not require a cleaning turnover (e.g. 'Skip cleaning today', 'Do not disturb until 11 AM', 'Allergic to feather pillows').\n"
        "   - Use kind='cleaning' ONLY when the guest explicitly requests room cleaning or housekeeping refresh.\n"
        "6. Respond with ONLY valid JSON matching this exact schema:\n"
        '{"room_number": "101" or null, "confidence": 0.0 to 1.0, "needs_review": true or false, "off_topic": false, '
        '"review_reason": string or null, "items": [{"title": string, "kind": "guest_request"|"note"|"cleaning"}]}'
    )

    user_prompt = (
        f"Known Rooms:\n{rooms_catalog}\n\n"
        f"{hint_line}\n"
        f"Guest Message:\n{raw_text}"
    )
    return [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": user_prompt},
    ]


async def _call_openrouter_endpoint(
    *,
    base_url: str,
    api_key: str,
    model: str,
    messages: list[dict[str, str]],
    timeout_seconds: float,
    reasoning_enabled: bool,
    use_json_mode: bool,
) -> _ProviderAttempt:
    endpoint = f"{base_url.rstrip('/')}/chat/completions"
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
        "HTTP-Referer": "http://localhost:5173",
        "X-Title": "Housekeeping Board",
    }

    payload: dict[str, Any] = {
        "model": model,
        "messages": messages,
        "temperature": 0.1,
        "max_tokens": 800,
    }
    if reasoning_enabled:
        payload["reasoning"] = {"enabled": True}
    if use_json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            response = await client.post(endpoint, headers=headers, json=payload)

            # Retry once without optional reasoning parameter if provider rejects extra body field
            if response.status_code == 400 and reasoning_enabled:
                fallback_payload = dict(payload)
                fallback_payload.pop("reasoning", None)
                response = await client.post(endpoint, headers=headers, json=fallback_payload)

            if response.status_code >= 400:
                return _ProviderAttempt(
                    ok=False,
                    model_used=model,
                    raw_output=response.text[:1000],
                    error=f"HTTP {response.status_code} from {model}",
                )

            data = response.json()
            choices = data.get("choices") or []
            if not choices:
                return _ProviderAttempt(
                    ok=False,
                    model_used=model,
                    raw_output=json.dumps(data)[:1000],
                    error=f"Empty choices returned by {model}",
                )

            message = choices[0].get("message") or {}
            content = message.get("content") or ""
            if isinstance(content, list):
                content = "".join(
                    part.get("text", "") for part in content if isinstance(part, dict)
                )

            if not content.strip():
                return _ProviderAttempt(
                    ok=False,
                    model_used=model,
                    raw_output=json.dumps(message)[:1000],
                    error=f"Empty message content returned by {model}",
                )

            extraction = _parse_llm_payload(content)
            return _ProviderAttempt(
                ok=True,
                extraction=extraction,
                model_used=model,
                raw_output=content[:4000],
            )
    except (httpx.TimeoutException, httpx.HTTPError) as exc:
        return _ProviderAttempt(
            ok=False,
            model_used=model,
            error=f"Network/timeout calling {model}: {exc.__class__.__name__}",
        )
    except (ValueError, KeyError, json.JSONDecodeError, ValidationError) as exc:
        return _ProviderAttempt(
            ok=False,
            model_used=model,
            error=f"Unparseable JSON from {model}: {exc}",
        )


async def _run_llm_with_fallback(
    settings: Settings,
    raw_text: str,
    room_hint: Optional[str],
    rooms: list[Room],
) -> _ProviderAttempt:
    messages = _build_messages(raw_text, room_hint, rooms)
    attempts: list[tuple[str, str]] = []
    if settings.has_primary_ai_key:
        attempts.append((settings.openrouter_api_key.strip(), settings.openrouter_model))
    if settings.has_fallback_ai_key:
        attempts.append(
            (settings.openrouter_fallback_api_key.strip(), settings.openrouter_fallback_model)
        )

    if not attempts:
        return _ProviderAttempt(
            ok=False,
            error="No AI API key configured. Request queued for staff review.",
        )

    errors: list[str] = []
    for api_key, model in attempts:
        result = await _call_openrouter_endpoint(
            base_url=settings.openrouter_base_url,
            api_key=api_key,
            model=model,
            messages=messages,
            timeout_seconds=settings.openrouter_timeout_seconds,
            reasoning_enabled=settings.openrouter_reasoning_enabled,
            use_json_mode=settings.openrouter_use_json_mode,
        )
        if result.ok and result.extraction is not None:
            return result
        if result.error:
            errors.append(result.error)

    return _ProviderAttempt(
        ok=False,
        model_used=attempts[-1][1],
        error="; ".join(errors) if errors else "AI provider failed.",
    )


def _serialize_request(
    req: GuestRequest,
    room_map: dict[int, Room],
    created_tasks: Optional[list[Task]] = None,
) -> GuestRequestOut:
    proposed: list[ProposedAction] = []
    if req.proposed_actions_json:
        try:
            raw_items = json.loads(req.proposed_actions_json)
            for item in raw_items:
                proposed.append(ProposedAction.model_validate(item))
        except (ValueError, ValidationError):
            proposed = []

    resolved_room = room_map.get(req.resolved_room_id) if req.resolved_room_id else None
    return GuestRequestOut(
        id=req.id,
        raw_text=req.raw_text,
        room_hint=req.room_hint,
        status=req.status,
        resolved_room_id=req.resolved_room_id,
        resolved_room_number=resolved_room.room_number if resolved_room else None,
        confidence=req.confidence,
        llm_model=req.llm_model,
        review_reason=req.review_reason,
        proposed_actions=proposed,
        created_tasks=created_tasks or [],
        created_at=req.created_at,
        resolved_at=req.resolved_at,
    )


async def submit_guest_request(
    db: Session,
    payload: GuestRequestIn,
    settings: Optional[Settings] = None,
) -> GuestRequestOut:
    active_settings = settings or get_settings()
    rooms = list(db.scalars(select(Room).order_by(Room.room_number.asc())).all())
    rooms_by_number = {r.room_number.lower(): r for r in rooms}
    rooms_by_id = {r.id: r for r in rooms}

    # Strict domain-scope guardrail: ignore general knowledge/off-topic queries immediately
    if _is_clearly_off_topic(payload.message):
        now = utcnow()
        req = GuestRequest(
            raw_text=payload.message,
            room_hint=payload.room_number,
            status="rejected",
            resolved_room_id=None,
            confidence=0.0,
            llm_model="domain-guardrail",
            llm_raw_output=None,
            review_reason=_OFF_TOPIC_MESSAGE,
            proposed_actions_json=json.dumps([]),
            created_at=now,
            resolved_at=now,
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        return _serialize_request(req, rooms_by_id)

    attempt = await _run_llm_with_fallback(
        active_settings, payload.message, payload.room_number, rooms
    )

    if not attempt.ok or attempt.extraction is None:
        matched_hint = (
            rooms_by_number.get(payload.room_number.lower())
            if payload.room_number
            else None
        )
        req = GuestRequest(
            raw_text=payload.message,
            room_hint=payload.room_number,
            status="needs_review",
            resolved_room_id=matched_hint.id if matched_hint else None,
            confidence=None,
            llm_model=attempt.model_used,
            llm_raw_output=attempt.raw_output,
            review_reason=f"AI triage could not complete automatically ({attempt.error}). Please review and assign manually.",
            proposed_actions_json=json.dumps([]),
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        return _serialize_request(req, rooms_by_id)

    ext = attempt.extraction
    if ext.off_topic:
        now = utcnow()
        req = GuestRequest(
            raw_text=payload.message,
            room_hint=payload.room_number,
            status="rejected",
            resolved_room_id=None,
            confidence=ext.confidence,
            llm_model=attempt.model_used,
            llm_raw_output=attempt.raw_output,
            review_reason=_OFF_TOPIC_MESSAGE,
            proposed_actions_json=json.dumps([]),
            created_at=now,
            resolved_at=now,
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        return _serialize_request(req, rooms_by_id)

    text_rooms = _extract_explicit_room_mentions(payload.message)
    hint_num = payload.room_number.strip() if payload.room_number else None
    llm_num = ext.room_number.strip() if ext.room_number else None

    candidate_room_num = llm_num or hint_num
    matched_room: Optional[Room] = (
        rooms_by_number.get(candidate_room_num.lower())
        if candidate_room_num
        else None
    )

    review_reasons: list[str] = []
    if ext.needs_review:
        review_reasons.append(ext.review_reason or "Request marked unclear by AI triage.")

    # Guard 1: Check explicit room hint from UI/API exists
    if hint_num and hint_num.lower() not in rooms_by_number:
        review_reasons.append(
            f"Selected room '{hint_num}' does not exist on the board."
        )

    # Guard 2: Check any room explicitly mentioned in guest text exists and doesn't conflict
    unknown_text_rooms = [r for r in text_rooms if r.lower() not in rooms_by_number]
    if unknown_text_rooms:
        review_reasons.append(
            f"Message references room(s) {', '.join(unknown_text_rooms)} which do not exist on the board — please verify the guest's actual room."
        )
    elif len(text_rooms) > 1:
        review_reasons.append(
            f"Message mentions multiple rooms ({', '.join(text_rooms)}); please confirm the target room."
        )

    if hint_num and text_rooms and all(r.lower() != hint_num.lower() for r in text_rooms):
        review_reasons.append(
            f"Room conflict: Room {hint_num} was selected while message mentions Room {text_rooms[0]}."
        )
    elif hint_num and llm_num and hint_num.lower() != llm_num.lower():
        review_reasons.append(
            f"Room conflict: Room {hint_num} was selected while AI identified Room {llm_num}."
        )

    # Guard 3: Verify matched room exists
    if candidate_room_num and matched_room is None:
        msg = f"Referenced room '{candidate_room_num}' does not exist on the board."
        if msg not in review_reasons and not unknown_text_rooms:
            review_reasons.append(msg)
    elif matched_room is None and not unknown_text_rooms and not hint_num:
        review_reasons.append("No room number could be identified from the request.")

    # Guard 4: Protect vacant (dirty/ready) rooms from mistaken guest requests
    if (
        matched_room is not None
        and matched_room.status != "occupied"
        and any(item.kind in {"guest_request", "note"} for item in ext.items)
    ):
        review_reasons.append(
            f"Room {matched_room.room_number} is currently '{matched_room.status}' (unoccupied). Staff should confirm the guest's occupied room before applying."
        )

    if ext.confidence < active_settings.ai_confidence_threshold:
        review_reasons.append(
            f"Confidence ({ext.confidence:.2f}) is below threshold ({active_settings.ai_confidence_threshold:.2f})."
        )
    if not ext.items:
        review_reasons.append("No clear actionable tasks or notes were extracted.")

    proposed_json = json.dumps([item.model_dump() for item in ext.items])

    if review_reasons:
        has_room_conflict = any(
            reason.startswith("Room conflict:") or "do not exist on the board" in reason
            for reason in review_reasons
        )
        req = GuestRequest(
            raw_text=payload.message,
            room_hint=payload.room_number or ext.room_number,
            status="needs_review",
            resolved_room_id=None if has_room_conflict else (matched_room.id if matched_room else None),
            confidence=ext.confidence,
            llm_model=attempt.model_used,
            llm_raw_output=attempt.raw_output,
            review_reason=" ".join(review_reasons),
            proposed_actions_json=proposed_json,
        )
        db.add(req)
        db.commit()
        db.refresh(req)
        return _serialize_request(req, rooms_by_id)

    assert matched_room is not None
    now = utcnow()
    req = GuestRequest(
        raw_text=payload.message,
        room_hint=payload.room_number or matched_room.room_number,
        status="applied",
        resolved_room_id=matched_room.id,
        confidence=ext.confidence,
        llm_model=attempt.model_used,
        llm_raw_output=attempt.raw_output,
        review_reason=None,
        proposed_actions_json=proposed_json,
        created_at=now,
        resolved_at=now,
    )
    db.add(req)
    db.flush()

    created_tasks: list[Task] = []
    for item in ext.items:
        task = Task(
            room_id=matched_room.id,
            title=item.title,
            kind=item.kind,
            status="open",
            source="ai",
            assigned_to=matched_room.assigned_cleaner,
            source_request_id=req.id,
            created_at=now,
        )
        db.add(task)
        created_tasks.append(task)
        if item.kind == "cleaning" and matched_room.status == "ready":
            matched_room.status = "dirty"
            matched_room.updated_at = now

    db.commit()
    for t in created_tasks:
        db.refresh(t)
    db.refresh(req)
    return _serialize_request(req, rooms_by_id, created_tasks=created_tasks)


def list_guest_requests(db: Session, status_filter: Optional[str] = None) -> list[GuestRequestOut]:
    rooms = list(db.scalars(select(Room)).all())
    rooms_by_id = {r.id: r for r in rooms}

    stmt = select(GuestRequest).order_by(GuestRequest.created_at.desc(), GuestRequest.id.desc())
    if status_filter:
        stmt = stmt.where(GuestRequest.status == status_filter)
    requests = list(db.scalars(stmt).all())

    req_ids = [r.id for r in requests]
    tasks_by_req: dict[int, list[Task]] = {}
    if req_ids:
        linked_tasks = list(
            db.scalars(select(Task).where(Task.source_request_id.in_(req_ids))).all()
        )
        for t in linked_tasks:
            if t.source_request_id is not None:
                tasks_by_req.setdefault(t.source_request_id, []).append(t)

    return [
        _serialize_request(r, rooms_by_id, created_tasks=tasks_by_req.get(r.id, []))
        for r in requests
    ]


def resolve_guest_request(
    db: Session, request_id: int, payload: GuestRequestResolveIn
) -> GuestRequestOut:
    req = db.scalar(select(GuestRequest).where(GuestRequest.id == request_id))
    if req is None:
        raise RequestNotFoundError(f"Guest request {request_id} was not found.")
    if req.status != "needs_review":
        raise InvalidTransitionError(
            f"Guest request {request_id} is already '{req.status}'."
        )

    rooms = list(db.scalars(select(Room)).all())
    rooms_by_id = {r.id: r for r in rooms}
    rooms_by_number = {r.room_number.lower(): r for r in rooms}
    now = utcnow()

    if payload.action == "dismiss":
        req.status = "dismissed"
        req.review_reason = payload.note or req.review_reason or "Dismissed by staff."
        req.resolved_at = now
        db.commit()
        db.refresh(req)
        return _serialize_request(req, rooms_by_id)

    target_room: Optional[Room] = None
    if payload.room_id is not None:
        target_room = rooms_by_id.get(payload.room_id)
    elif payload.room_number:
        target_room = rooms_by_number.get(payload.room_number.strip().lower())
    elif req.resolved_room_id is not None:
        target_room = rooms_by_id.get(req.resolved_room_id)

    if target_room is None:
        raise RoomNotFoundError("Please select a valid target room to resolve this request.")

    items_to_create = list(payload.items)
    if not items_to_create:
        items_to_create = [
            ProposedAction(title=req.raw_text[:200], kind="guest_request")
        ]

    created_tasks: list[Task] = []
    for item in items_to_create:
        task = Task(
            room_id=target_room.id,
            title=item.title,
            kind=item.kind,
            status="open",
            source="staff",
            assigned_to=target_room.assigned_cleaner,
            source_request_id=req.id,
            created_at=now,
        )
        db.add(task)
        created_tasks.append(task)
        if item.kind == "cleaning" and target_room.status == "ready":
            target_room.status = "dirty"
            target_room.updated_at = now

    req.status = "resolved"
    req.resolved_room_id = target_room.id
    req.resolved_at = now
    req.proposed_actions_json = json.dumps([i.model_dump() for i in items_to_create])
    if payload.note:
        req.review_reason = payload.note

    db.commit()
    for t in created_tasks:
        db.refresh(t)
    db.refresh(req)
    return _serialize_request(req, rooms_by_id, created_tasks=created_tasks)
