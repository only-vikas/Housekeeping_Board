from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from ..models import BookingEvent, GuestRequest, Room, Task
from ..schemas import (
    BoardResponse,
    BoardSummary,
    BookingEventBatchOut,
    BookingEventIn,
    BookingEventResultOut,
    RoomPriorityIn,
    TaskCreateIn,
    TaskUpdateIn,
)
from ..seed import CLEANERS_ROSTER


class RoomNotFoundError(LookupError):
    pass


class TaskNotFoundError(LookupError):
    pass


class RequestNotFoundError(LookupError):
    pass


class InvalidTransitionError(ValueError):
    pass


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _load_room(db: Session, room_id: int) -> Room:
    stmt = (
        select(Room)
        .options(selectinload(Room.tasks))
        .where(Room.id == room_id)
    )
    room = db.scalar(stmt)
    if room is None:
        raise RoomNotFoundError(f"Room with id {room_id} was not found.")
    return room


def _ensure_open_cleaning_task(db: Session, room: Room, source: str = "system") -> Task:
    existing = next(
        (t for t in room.tasks if t.kind == "cleaning" and t.status == "open"),
        None,
    )
    if existing is not None:
        return existing

    task = Task(
        room_id=room.id,
        title="Full turnover clean",
        kind="cleaning",
        status="open",
        source=source,
        assigned_to=room.assigned_cleaner,
    )
    db.add(task)
    db.flush()
    room.tasks.insert(0, task)
    return task


def _room_priority_sort_key(room: Room) -> tuple[bool, datetime, str]:
    max_dt = datetime.max.replace(tzinfo=timezone.utc)
    arrival_dt = as_utc(room.next_arrival_at) or max_dt
    return (not bool(room.arriving_today), arrival_dt, room.room_number)


def get_board_state(db: Session) -> BoardResponse:
    rooms = list(
        db.scalars(
            select(Room)
            .options(selectinload(Room.tasks))
            .order_by(Room.room_number.asc())
        ).all()
    )
    rooms.sort(key=_room_priority_sort_key)

    occupied = sum(1 for r in rooms if r.status == "occupied")
    dirty = sum(1 for r in rooms if r.status == "dirty")
    ready = sum(1 for r in rooms if r.status == "ready")
    arriving_today = sum(1 for r in rooms if r.arriving_today)
    needs_review = (
        db.scalar(
            select(func.count())
            .select_from(GuestRequest)
            .where(GuestRequest.status == "needs_review")
        )
        or 0
    )

    cleaners = list(CLEANERS_ROSTER)
    for r in rooms:
        if r.assigned_cleaner and r.assigned_cleaner not in cleaners:
            cleaners.append(r.assigned_cleaner)

    return BoardResponse(
        rooms=rooms,
        summary=BoardSummary(
            occupied=occupied,
            dirty=dirty,
            ready=ready,
            arriving_today=arriving_today,
            needs_review=needs_review,
            total_rooms=len(rooms),
        ),
        cleaners=cleaners,
    )


def get_room_detail(db: Session, room_id: int) -> Room:
    return _load_room(db, room_id)


def checkout_room(db: Session, room_id: int) -> Room:
    room = _load_room(db, room_id)
    if room.status != "occupied":
        raise InvalidTransitionError(
            f"Room {room.room_number} is currently '{room.status}' and has no occupied guest to check out."
        )

    now = utcnow()
    room.status = "dirty"
    room.guest_name = None
    room.updated_at = now
    _ensure_open_cleaning_task(db, room, source="system")
    db.commit()
    return _load_room(db, room_id)


def checkin_room(db: Session, room_id: int, guest_name: Optional[str] = None) -> Room:
    room = _load_room(db, room_id)
    if room.status == "occupied":
        raise InvalidTransitionError(f"Room {room.room_number} is already occupied.")
    if room.status == "dirty":
        raise InvalidTransitionError(
            f"Room {room.room_number} is dirty and must be cleaned before checking a guest in."
        )

    now = utcnow()
    room.status = "occupied"
    room.guest_name = guest_name or room.next_guest_name or "Checked-in Guest"
    room.arriving_today = False
    room.next_arrival_at = None
    room.next_guest_name = None
    room.updated_at = now
    db.commit()
    return _load_room(db, room_id)


def update_room_priority(
    db: Session, room_id: int, payload: RoomPriorityIn
) -> Room:
    room = _load_room(db, room_id)
    now = utcnow()
    room.arriving_today = payload.arriving_today
    if payload.arriving_today:
        room.next_arrival_at = as_utc(payload.next_arrival_at)
        room.next_guest_name = payload.next_guest_name
    else:
        room.next_arrival_at = None
        room.next_guest_name = None
    room.updated_at = now
    db.commit()
    return _load_room(db, room_id)


def mark_room_cleaned(db: Session, room_id: int) -> Room:
    room = _load_room(db, room_id)
    if room.status == "occupied":
        raise InvalidTransitionError(
            f"Room {room.room_number} is occupied. Check the guest out before marking it cleaned."
        )
    if room.status == "ready":
        raise InvalidTransitionError(f"Room {room.room_number} is already ready.")

    now = utcnow()
    open_cleaning_tasks = [
        t for t in room.tasks if t.kind == "cleaning" and t.status == "open"
    ]
    if open_cleaning_tasks:
        for task in open_cleaning_tasks:
            task.status = "completed"
            task.completed_at = now
    else:
        db.add(
            Task(
                room_id=room.id,
                title="Turnover clean verified",
                kind="cleaning",
                status="completed",
                source="staff",
                assigned_to=room.assigned_cleaner,
                completed_at=now,
            )
        )

    room.status = "ready"
    room.last_cleaned_at = now
    room.updated_at = now
    db.commit()
    return _load_room(db, room_id)


def assign_cleaner(db: Session, room_id: int, cleaner: Optional[str]) -> Room:
    room = _load_room(db, room_id)
    now = utcnow()
    room.assigned_cleaner = cleaner
    room.updated_at = now
    for task in room.tasks:
        if task.status == "open":
            task.assigned_to = cleaner
    db.commit()
    return _load_room(db, room_id)


def create_task(
    db: Session,
    room_id: int,
    payload: TaskCreateIn,
    source: str = "staff",
    source_request_id: Optional[int] = None,
) -> Task:
    room = _load_room(db, room_id)
    now = utcnow()
    task = Task(
        room_id=room.id,
        title=payload.title,
        kind=payload.kind,
        status="open",
        source=source,
        assigned_to=payload.assigned_to or room.assigned_cleaner,
        source_request_id=source_request_id,
        created_at=now,
    )
    db.add(task)

    if payload.kind == "cleaning" and room.status == "ready":
        room.status = "dirty"
        room.updated_at = now

    db.commit()
    db.refresh(task)
    return task


def update_task(db: Session, task_id: int, payload: TaskUpdateIn) -> tuple[Task, Room]:
    task = db.scalar(select(Task).where(Task.id == task_id))
    if task is None:
        raise TaskNotFoundError(f"Task {task_id} was not found.")

    room = _load_room(db, task.room_id)
    now = utcnow()

    if payload.title is not None:
        task.title = payload.title

    if "assigned_to" in payload.model_fields_set:
        cleaned_assignee = payload.assigned_to.strip() if payload.assigned_to else None
        task.assigned_to = cleaned_assignee or None

    if payload.status is not None and payload.status != task.status:
        if payload.status == "completed":
            task.status = "completed"
            task.completed_at = now
            db.flush()

            if task.kind == "cleaning" and room.status == "dirty":
                remaining_open_cleaning = db.scalar(
                    select(func.count())
                    .select_from(Task)
                    .where(
                        Task.room_id == room.id,
                        Task.kind == "cleaning",
                        Task.status == "open",
                    )
                ) or 0
                if remaining_open_cleaning == 0:
                    room.status = "ready"
                    room.last_cleaned_at = now
                    room.updated_at = now
        else:
            task.status = "open"
            task.completed_at = None
            if task.kind == "cleaning" and room.status == "ready":
                room.status = "dirty"
                room.updated_at = now

    db.commit()
    db.refresh(task)
    return task, _load_room(db, room.id)


def delete_task(db: Session, task_id: int) -> Room:
    task = db.scalar(select(Task).where(Task.id == task_id))
    if task is None:
        raise TaskNotFoundError(f"Task {task_id} was not found.")

    room_id = task.room_id
    db.delete(task)
    db.commit()
    return _load_room(db, room_id)


def ingest_booking_events(
    db: Session,
    events: list[BookingEventIn],
    parse_errors: Optional[list[str]] = None,
) -> BookingEventBatchOut:
    results: list[BookingEventResultOut] = []
    errors = list(parse_errors or [])
    applied_count = 0
    dup_count = 0
    stale_count = 0

    for event in events:
        event_time = as_utc(event.occurred_at)
        assert event_time is not None

        existing_event = db.scalar(
            select(BookingEvent).where(BookingEvent.event_id == event.event_id)
        )
        if existing_event is not None:
            dup_count += 1
            same_payload = (
                existing_event.event_type == event.type
                and existing_event.room_number == event.room
                and as_utc(existing_event.occurred_at) == event_time
            )
            dup_detail = (
                f"Event '{event.event_id}' was already processed earlier."
                if same_payload
                else f"Event '{event.event_id}' was already processed earlier (conflicting payload ignored)."
            )
            results.append(
                BookingEventResultOut(
                    event_id=event.event_id,
                    type=event.type,
                    room=event.room,
                    occurred_at=event_time,
                    outcome="duplicate_ignored",
                    detail=dup_detail,
                )
            )
            continue

        room = db.scalar(
            select(Room)
            .options(selectinload(Room.tasks))
            .where(Room.room_number == event.room)
        )
        if room is None:
            record = BookingEvent(
                event_id=event.event_id,
                event_type=event.type,
                room_number=event.room,
                occurred_at=event_time,
                guest_name=event.guest_name,
                outcome="room_not_found",
                detail=f"Room '{event.room}' does not exist on the housekeeping board.",
            )
            db.add(record)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                dup_count += 1
                results.append(
                    BookingEventResultOut(
                        event_id=event.event_id,
                        type=event.type,
                        room=event.room,
                        occurred_at=event_time,
                        outcome="duplicate_ignored",
                        detail=f"Concurrent duplicate event '{event.event_id}' ignored.",
                    )
                )
                continue

            errors.append(record.detail)
            results.append(
                BookingEventResultOut(
                    event_id=event.event_id,
                    type=event.type,
                    room=event.room,
                    occurred_at=event_time,
                    outcome="room_not_found",
                    detail=record.detail,
                )
            )
            continue

        latest_applied = as_utc(room.last_booking_event_at)
        if latest_applied is not None and event_time <= latest_applied:
            stale_count += 1
            detail = (
                f"Ignored out-of-order {event.type} ({event_time.isoformat()}) "
                f"because room {room.room_number} already applied a newer event ({latest_applied.isoformat()})."
            )
            record = BookingEvent(
                event_id=event.event_id,
                event_type=event.type,
                room_number=event.room,
                occurred_at=event_time,
                guest_name=event.guest_name,
                outcome="stale_ignored",
                detail=detail,
            )
            db.add(record)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                dup_count += 1
                stale_count -= 1
                results.append(
                    BookingEventResultOut(
                        event_id=event.event_id,
                        type=event.type,
                        room=event.room,
                        occurred_at=event_time,
                        outcome="duplicate_ignored",
                        detail=f"Concurrent duplicate event '{event.event_id}' ignored.",
                    )
                )
                continue

            results.append(
                BookingEventResultOut(
                    event_id=event.event_id,
                    type=event.type,
                    room=event.room,
                    occurred_at=event_time,
                    outcome="stale_ignored",
                    detail=detail,
                )
            )
            continue

        now = utcnow()
        if event.type == "checkout":
            room.status = "dirty"
            room.guest_name = None
            room.updated_at = now
            room.last_booking_event_at = event_time
            _ensure_open_cleaning_task(db, room, source="system")
            detail = f"Checked out room {room.room_number} -> marked dirty and ensured cleaning task."
        else:
            room.status = "occupied"
            room.guest_name = event.guest_name or room.next_guest_name or room.guest_name or "Checked-in Guest"
            room.arriving_today = False
            room.next_arrival_at = None
            room.next_guest_name = None
            room.updated_at = now
            room.last_booking_event_at = event_time
            for t in room.tasks:
                if t.kind == "cleaning" and t.status == "open" and t.source == "system":
                    t.status = "completed"
                    t.completed_at = now
            detail = f"Checked in room {room.room_number} -> marked occupied."

        record = BookingEvent(
            event_id=event.event_id,
            event_type=event.type,
            room_number=event.room,
            occurred_at=event_time,
            guest_name=event.guest_name,
            outcome="applied",
            detail=detail,
        )
        db.add(record)
        try:
            db.commit()
        except IntegrityError:
            db.rollback()
            dup_count += 1
            results.append(
                BookingEventResultOut(
                    event_id=event.event_id,
                    type=event.type,
                    room=event.room,
                    occurred_at=event_time,
                    outcome="duplicate_ignored",
                    detail=f"Concurrent duplicate event '{event.event_id}' ignored.",
                )
            )
            continue

        applied_count += 1
        results.append(
            BookingEventResultOut(
                event_id=event.event_id,
                type=event.type,
                room=event.room,
                occurred_at=event_time,
                outcome="applied",
                detail=detail,
            )
        )

    return BookingEventBatchOut(
        processed=len(events),
        applied=applied_count,
        duplicates_ignored=dup_count,
        stale_ignored=stale_count,
        errors=errors,
        results=results,
    )
