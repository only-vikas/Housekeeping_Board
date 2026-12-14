from __future__ import annotations

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import (
    AssignCleanerIn,
    BoardResponse,
    CheckInIn,
    RoomOut,
    RoomPriorityIn,
    TaskCreateIn,
    TaskOut,
)
from ..services import room_service

router = APIRouter(prefix="/api/rooms", tags=["rooms"])


@router.get("", response_model=BoardResponse)
def list_board_rooms(db: Session = Depends(get_db)) -> BoardResponse:
    return room_service.get_board_state(db)


@router.get("/{room_id}", response_model=RoomOut)
def get_room(room_id: int, db: Session = Depends(get_db)) -> RoomOut:
    return room_service.get_room_detail(db, room_id)


@router.post("/{room_id}/checkout", response_model=RoomOut)
def checkout_room(room_id: int, db: Session = Depends(get_db)) -> RoomOut:
    return room_service.checkout_room(db, room_id)


@router.post("/{room_id}/checkin", response_model=RoomOut)
def checkin_room(
    room_id: int,
    payload: CheckInIn | None = None,
    db: Session = Depends(get_db),
) -> RoomOut:
    guest_name = payload.guest_name if payload else None
    return room_service.checkin_room(db, room_id, guest_name=guest_name)


@router.post("/{room_id}/mark-cleaned", response_model=RoomOut)
def mark_room_cleaned(room_id: int, db: Session = Depends(get_db)) -> RoomOut:
    return room_service.mark_room_cleaned(db, room_id)


@router.patch("/{room_id}/cleaner", response_model=RoomOut)
def assign_cleaner(
    room_id: int,
    payload: AssignCleanerIn,
    db: Session = Depends(get_db),
) -> RoomOut:
    return room_service.assign_cleaner(db, room_id, payload.cleaner)


@router.patch("/{room_id}/priority", response_model=RoomOut)
def update_priority(
    room_id: int,
    payload: RoomPriorityIn,
    db: Session = Depends(get_db),
) -> RoomOut:
    return room_service.update_room_priority(db, room_id, payload)


@router.post(
    "/{room_id}/tasks",
    response_model=TaskOut,
    status_code=status.HTTP_201_CREATED,
)
def add_room_task(
    room_id: int,
    payload: TaskCreateIn,
    db: Session = Depends(get_db),
) -> TaskOut:
    return room_service.create_task(db, room_id, payload, source="staff")
