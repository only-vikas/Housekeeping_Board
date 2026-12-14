from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from ..models import GuestRequest, Room, Task
from ..schemas import (
    BoardResponse,
    BoardSummary,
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
