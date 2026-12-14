from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import RoomOut, TaskOut, TaskUpdateIn
from ..services import room_service

router = APIRouter(prefix="/api/tasks", tags=["tasks"])


class TaskUpdateResult(BaseModel):
    task: TaskOut
    room: RoomOut


@router.patch("/{task_id}", response_model=TaskUpdateResult)
def update_task(
    task_id: int,
    payload: TaskUpdateIn,
    db: Session = Depends(get_db),
) -> TaskUpdateResult:
    task, room = room_service.update_task(db, task_id, payload)
    return TaskUpdateResult(task=task, room=room)


@router.delete("/{task_id}", response_model=RoomOut)
def delete_task(task_id: int, db: Session = Depends(get_db)) -> RoomOut:
    return room_service.delete_task(db, task_id)
