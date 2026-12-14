from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator

RoomStatus = Literal["occupied", "dirty", "ready"]
TaskKind = Literal["cleaning", "guest_request", "note"]
TaskStatus = Literal["open", "completed"]
TaskSource = Literal["system", "staff", "ai"]
RequestStatus = Literal["applied", "needs_review", "resolved", "dismissed", "rejected"]
BookingEventType = Literal["checkin", "checkout"]


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_id: int
    title: str
    kind: TaskKind
    status: TaskStatus
    source: TaskSource
    assigned_to: Optional[str] = None
    source_request_id: Optional[int] = None
    created_at: datetime
    completed_at: Optional[datetime] = None


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    room_number: str
    floor: int
    room_type: str
    status: RoomStatus
    guest_name: Optional[str] = None
    assigned_cleaner: Optional[str] = None
    arriving_today: bool = False
    next_arrival_at: Optional[datetime] = None
    next_guest_name: Optional[str] = None
    last_cleaned_at: Optional[datetime] = None
    last_booking_event_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    tasks: list[TaskOut] = []


class BoardSummary(BaseModel):
    occupied: int
    dirty: int
    ready: int
    arriving_today: int = 0
    needs_review: int
    total_rooms: int


class BoardResponse(BaseModel):
    rooms: list[RoomOut]
    summary: BoardSummary
    cleaners: list[str]


class RoomPriorityIn(BaseModel):
    arriving_today: bool
    next_arrival_at: Optional[datetime] = None
    next_guest_name: Optional[str] = Field(default=None, max_length=120)

    @field_validator("next_guest_name")
    @classmethod
    def normalize_next_guest_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None


class AssignCleanerIn(BaseModel):
    cleaner: Optional[str] = Field(default=None, max_length=80)

    @field_validator("cleaner")
    @classmethod
    def normalize_cleaner(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None


class CheckInIn(BaseModel):
    guest_name: Optional[str] = Field(default=None, max_length=120)

    @field_validator("guest_name")
    @classmethod
    def normalize_guest_name(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None


class TaskCreateIn(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    kind: TaskKind = "guest_request"
    assigned_to: Optional[str] = Field(default=None, max_length=80)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Task title cannot be blank.")
        return trimmed

    @field_validator("assigned_to")
    @classmethod
    def normalize_assignee(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None


class TaskUpdateIn(BaseModel):
    status: Optional[TaskStatus] = None
    assigned_to: Optional[str] = Field(default=None, max_length=80)
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Task title cannot be blank.")
        return trimmed


class ProposedAction(BaseModel):
    title: str = Field(..., min_length=1, max_length=240)
    kind: TaskKind = "guest_request"

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Action title cannot be blank.")
        return trimmed


class GuestRequestIn(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    room_number: Optional[str] = Field(default=None, max_length=32)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Guest message cannot be empty.")
        return trimmed

    @field_validator("room_number")
    @classmethod
    def normalize_room(cls, value: Optional[str]) -> Optional[str]:
        if value is None:
            return None
        trimmed = value.strip()
        return trimmed if trimmed else None


class GuestRequestOut(BaseModel):
    id: int
    raw_text: str
    room_hint: Optional[str] = None
    status: RequestStatus
    resolved_room_id: Optional[int] = None
    resolved_room_number: Optional[str] = None
    confidence: Optional[float] = None
    llm_model: Optional[str] = None
    review_reason: Optional[str] = None
    proposed_actions: list[ProposedAction] = []
    created_tasks: list[TaskOut] = []
    created_at: datetime
    resolved_at: Optional[datetime] = None


class GuestRequestResolveIn(BaseModel):
    action: Literal["approve", "dismiss"]
    room_id: Optional[int] = None
    room_number: Optional[str] = Field(default=None, max_length=32)
    items: list[ProposedAction] = Field(default_factory=list)
    note: Optional[str] = Field(default=None, max_length=300)


class BookingEventIn(BaseModel):
    event_id: str = Field(..., min_length=1, max_length=128)
    type: BookingEventType
    room: str = Field(..., min_length=1, max_length=16)
    occurred_at: datetime
    guest_name: Optional[str] = Field(default=None, max_length=120)

    @field_validator("event_id", "room")
    @classmethod
    def validate_non_blank(cls, value: str) -> str:
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Field cannot be blank.")
        return trimmed


class BookingEventBatchIn(BaseModel):
    events: Optional[list[BookingEventIn]] = None
    jsonl: Optional[str] = None


class BookingEventResultOut(BaseModel):
    event_id: str
    type: str
    room: str
    occurred_at: datetime
    outcome: str
    detail: str


class BookingEventBatchOut(BaseModel):
    processed: int
    applied: int
    duplicates_ignored: int
    stale_ignored: int
    errors: list[str] = []
    results: list[BookingEventResultOut] = []


class HealthOut(BaseModel):
    status: str
    database_connected: bool
    database_backend: str
    ai_configured: bool
    primary_model: str
    fallback_model: str
    room_count: int
