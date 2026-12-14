from __future__ import annotations

from fastapi.testclient import TestClient


SAMPLE_FOUR_EVENTS = "\n".join(
    [
        '{"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}',
        '{"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}',
        '{"event_id": "e2", "type": "checkin", "room": "102", "occurred_at": "2027-01-10T14:00:00Z"}',
        '{"event_id": "e3", "type": "checkout", "room": "102", "occurred_at": "2027-01-10T09:00:00Z"}',
    ]
)


def test_sample_four_booking_events_idempotent_and_chronological(client: TestClient) -> None:
    res = client.post("/api/booking-events", json={"jsonl": SAMPLE_FOUR_EVENTS})
    assert res.status_code == 200
    summary = res.json()
    assert summary["processed"] == 4
    assert summary["applied"] == 2
    assert summary["duplicates_ignored"] == 1
    assert summary["stale_ignored"] == 1

    board = client.get("/api/rooms").json()
    room_101 = next(r for r in board["rooms"] if r["room_number"] == "101")
    room_102 = next(r for r in board["rooms"] if r["room_number"] == "102")

    # After all four: Room 101 is Dirty (with single cleaning task), Room 102 is Occupied!
    assert room_101["status"] == "dirty"
    open_cleaning_101 = [
        t for t in room_101["tasks"] if t["kind"] == "cleaning" and t["status"] == "open"
    ]
    assert len(open_cleaning_101) == 1
    assert room_102["status"] == "occupied"

    # Replaying the exact same batch again is 100% idempotent
    replay = client.post("/api/booking-events", json={"jsonl": SAMPLE_FOUR_EVENTS}).json()
    assert replay["applied"] == 0
    assert replay["duplicates_ignored"] == 4


def test_booking_events_rejects_empty_and_handles_partial_malformed_lines(client: TestClient) -> None:
    assert client.post("/api/booking-events", content="").status_code == 422

    mixed = "\n".join(
        [
            "not valid json",
            '{"event_id": "e10", "type": "checkout", "room": "103", "occurred_at": "2027-01-10T11:00:00Z"}',
        ]
    )
    res = client.post("/api/booking-events", json={"jsonl": mixed})
    assert res.status_code == 200
    data = res.json()
    assert data["applied"] == 1
    assert len(data["errors"]) == 1
