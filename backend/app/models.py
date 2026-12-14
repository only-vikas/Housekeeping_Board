from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Room(Base):
    __tablename__ = "rooms"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_number: Mapped[str] = mapped_column(String(16), unique=True, index=True, nullable=False)
    floor: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    room_type: Mapped[str] = mapped_column(String(40), nullable=False, default="Standard Queen")
    status: Mapped[str] = mapped_column(String(16), index=True, nullable=False, default="ready")
    guest_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    assigned_cleaner: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    arriving_today: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    next_arrival_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    next_guest_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    last_cleaned_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    last_booking_event_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow
    )

    tasks: Mapped[list["Task"]] = relationship(
        "Task",
        back_populates="room",
        cascade="all, delete-orphan",
        order_by="desc(Task.created_at), desc(Task.id)",
    )


class GuestRequest(Base):
    __tablename__ = "guest_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    raw_text: Mapped[str] = mapped_column(Text, nullable=False)
    room_hint: Mapped[Optional[str]] = mapped_column(String(32), nullable=True)
    status: Mapped[str] = mapped_column(String(24), index=True, nullable=False, default="needs_review")
    resolved_room_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("rooms.id", ondelete="SET NULL"), nullable=True
    )
    confidence: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    llm_model: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    llm_raw_output: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    review_reason: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    proposed_actions_json: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    resolved_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    resolved_room: Mapped[Optional[Room]] = relationship("Room", foreign_keys=[resolved_room_id])


class Task(Base):
    __tablename__ = "tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    room_id: Mapped[int] = mapped_column(
        ForeignKey("rooms.id", ondelete="CASCADE"), index=True, nullable=False
    )
    title: Mapped[str] = mapped_column(String(240), nullable=False)
    kind: Mapped[str] = mapped_column(String(24), nullable=False, default="cleaning")
    status: Mapped[str] = mapped_column(String(16), index=True, nullable=False, default="open")
    source: Mapped[str] = mapped_column(String(24), nullable=False, default="staff")
    assigned_to: Mapped[Optional[str]] = mapped_column(String(80), nullable=True)
    source_request_id: Mapped[Optional[int]] = mapped_column(
        ForeignKey("guest_requests.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    room: Mapped[Room] = relationship("Room", back_populates="tasks")


class BookingEvent(Base):
    __tablename__ = "booking_events"

    event_id: Mapped[str] = mapped_column(String(128), primary_key=True)
    event_type: Mapped[str] = mapped_column(String(24), nullable=False)
    room_number: Mapped[str] = mapped_column(String(16), index=True, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    guest_name: Mapped[Optional[str]] = mapped_column(String(120), nullable=True)
    outcome: Mapped[str] = mapped_column(String(32), nullable=False)
    detail: Mapped[str] = mapped_column(Text, nullable=False)
    received_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utcnow)
