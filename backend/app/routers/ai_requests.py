from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from ..database import get_db
from ..schemas import GuestRequestIn, GuestRequestOut, GuestRequestResolveIn
from ..services import ai_service

router = APIRouter(prefix="/api/guest-requests", tags=["ai-requests"])


@router.post(
    "",
    response_model=GuestRequestOut,
    status_code=status.HTTP_201_CREATED,
)
async def submit_guest_request(
    payload: GuestRequestIn,
    db: Session = Depends(get_db),
) -> GuestRequestOut:
    return await ai_service.submit_guest_request(db, payload)


@router.get("", response_model=list[GuestRequestOut])
def list_guest_requests(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
) -> list[GuestRequestOut]:
    return ai_service.list_guest_requests(db, status_filter=status_filter)


@router.post("/{request_id}/resolve", response_model=GuestRequestOut)
def resolve_guest_request(
    request_id: int,
    payload: GuestRequestResolveIn,
    db: Session = Depends(get_db),
) -> GuestRequestOut:
    return ai_service.resolve_guest_request(db, request_id, payload)
