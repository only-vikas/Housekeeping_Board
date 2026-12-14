from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .models import Room, Task

CLEANERS_ROSTER: list[str] = [
    "Maya Lin",
    "Mateo Cruz",
    "Priya Nair",
    "Samir Patel",
]


def seed_initial_rooms(db: Session) -> int:
    """
    Seed 10 realistic hotel rooms (including 101, 102, 103) if the rooms table is empty.
    Returns the number of rooms inserted (0 if already populated).
    """
    existing_count = db.scalar(select(func.count()).select_from(Room)) or 0
    if existing_count > 0:
        return 0

    now = datetime.now(timezone.utc)

    seed_rooms = [
        {
            "room_number": "101",
            "floor": 1,
            "room_type": "Deluxe King",
            "status": "occupied",
            "guest_name": "Claire Vance",
            "assigned_cleaner": "Maya Lin",
            "arriving_today": True,
            "next_arrival_at": now + timedelta(hours=5),
            "next_guest_name": "Sofia Reyes",
            "last_cleaned_at": now - timedelta(hours=18),
            "tasks": [],
        },
        {
            "room_number": "102",
            "floor": 1,
            "room_type": "Standard Queen",
            "status": "dirty",
            "guest_name": None,
            "assigned_cleaner": "Mateo Cruz",
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(days=2),
            "tasks": [
                {
                    "title": "Full turnover clean",
                    "kind": "cleaning",
                    "status": "open",
                    "source": "system",
                    "assigned_to": "Mateo Cruz",
                }
            ],
        },
        {
            "room_number": "103",
            "floor": 1,
            "room_type": "Garden Terrace",
            "status": "ready",
            "guest_name": None,
            "assigned_cleaner": "Priya Nair",
            "arriving_today": True,
            "next_arrival_at": now + timedelta(hours=1, minutes=30),
            "next_guest_name": "Liam O'Connor",
            "last_cleaned_at": now - timedelta(hours=2),
            "tasks": [],
        },
        {
            "room_number": "104",
            "floor": 1,
            "room_type": "Twin Studio",
            "status": "occupied",
            "guest_name": "Marcus & Hannah Cole",
            "assigned_cleaner": "Samir Patel",
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(days=1),
            "tasks": [
                {
                    "title": "Deliver hypoallergenic pillows",
                    "kind": "guest_request",
                    "status": "open",
                    "source": "staff",
                    "assigned_to": "Samir Patel",
                }
            ],
        },
        {
            "room_number": "105",
            "floor": 1,
            "room_type": "Accessible King",
            "status": "dirty",
            "guest_name": None,
            "assigned_cleaner": None,
            "arriving_today": True,
            "next_arrival_at": now + timedelta(hours=2),
            "next_guest_name": "Devon Brooks",
            "last_cleaned_at": now - timedelta(days=1, hours=6),
            "tasks": [
                {
                    "title": "Full turnover clean",
                    "kind": "cleaning",
                    "status": "open",
                    "source": "system",
                    "assigned_to": None,
                }
            ],
        },
        {
            "room_number": "201",
            "floor": 2,
            "room_type": "Corner Suite",
            "status": "occupied",
            "guest_name": "Dr. Aris Thorne",
            "assigned_cleaner": "Maya Lin",
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(hours=20),
            "tasks": [
                {
                    "title": "Skip cleaning today per guest preference",
                    "kind": "note",
                    "status": "open",
                    "source": "staff",
                    "assigned_to": "Maya Lin",
                }
            ],
        },
        {
            "room_number": "202",
            "floor": 2,
            "room_type": "Deluxe King",
            "status": "dirty",
            "guest_name": None,
            "assigned_cleaner": "Priya Nair",
            "arriving_today": True,
            "next_arrival_at": now + timedelta(hours=4),
            "next_guest_name": "Nadia Vance",
            "last_cleaned_at": now - timedelta(days=3),
            "tasks": [
                {
                    "title": "Full turnover clean",
                    "kind": "cleaning",
                    "status": "open",
                    "source": "system",
                    "assigned_to": "Priya Nair",
                },
                {
                    "title": "Replenish espresso pods",
                    "kind": "guest_request",
                    "status": "open",
                    "source": "staff",
                    "assigned_to": "Priya Nair",
                },
            ],
        },
        {
            "room_number": "203",
            "floor": 2,
            "room_type": "Standard Queen",
            "status": "ready",
            "guest_name": None,
            "assigned_cleaner": "Mateo Cruz",
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(hours=1),
            "tasks": [],
        },
        {
            "room_number": "204",
            "floor": 2,
            "room_type": "Standard Queen",
            "status": "occupied",
            "guest_name": "Sora Takahashi",
            "assigned_cleaner": None,
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(hours=16),
            "tasks": [],
        },
        {
            "room_number": "205",
            "floor": 2,
            "room_type": "Penthouse Loft",
            "status": "ready",
            "guest_name": None,
            "assigned_cleaner": "Samir Patel",
            "arriving_today": False,
            "next_arrival_at": None,
            "next_guest_name": None,
            "last_cleaned_at": now - timedelta(minutes=45),
            "tasks": [],
        },
    ]

    for item in seed_rooms:
        room = Room(
            room_number=item["room_number"],
            floor=item["floor"],
            room_type=item["room_type"],
            status=item["status"],
            guest_name=item["guest_name"],
            assigned_cleaner=item["assigned_cleaner"],
            arriving_today=item["arriving_today"],
            next_arrival_at=item["next_arrival_at"],
            next_guest_name=item["next_guest_name"],
            last_cleaned_at=item["last_cleaned_at"],
        )
        db.add(room)
        db.flush()
        for task_spec in item["tasks"]:
            db.add(
                Task(
                    room_id=room.id,
                    title=task_spec["title"],
                    kind=task_spec["kind"],
                    status=task_spec["status"],
                    source=task_spec["source"],
                    assigned_to=task_spec["assigned_to"],
                )
            )

    db.commit()
    return len(seed_rooms)


def backfill_arrival_priorities_once(db: Session) -> None:
    """
    One-time helper when migrating an existing DB to the Priority feature:
    marks sample arrivals on rooms 101, 103, 105, and 202 so Priority sorting
    is immediately visible without modifying existing room statuses or tasks.
    """
    now = datetime.now(timezone.utc)
    defaults = {
        "101": (now + timedelta(hours=5), "Sofia Reyes"),
        "103": (now + timedelta(hours=1, minutes=30), "Liam O'Connor"),
        "105": (now + timedelta(hours=2), "Devon Brooks"),
        "202": (now + timedelta(hours=4), "Nadia Vance"),
    }
    rooms = list(db.scalars(select(Room).where(Room.room_number.in_(list(defaults.keys())))).all())
    for room in rooms:
        arrival_at, guest = defaults[room.room_number]
        room.arriving_today = True
        room.next_arrival_at = arrival_at
        room.next_guest_name = guest
    db.commit()
