from __future__ import annotations

from fastapi.testclient import TestClient


def _find_room(board: dict, room_number: str) -> dict:
    return next(r for r in board["rooms"] if r["room_number"] == room_number)


def test_board_lists_grouped_rooms_and_summary(client: TestClient) -> None:
    res = client.get("/api/rooms")
    assert res.status_code == 200
    board = res.json()
    assert board["summary"]["total_rooms"] == 10
    assert board["summary"]["occupied"] >= 1
    assert board["summary"]["dirty"] >= 1
    assert board["summary"]["ready"] >= 1
    assert "Maya Lin" in board["cleaners"]


def test_checkout_creates_cleaning_task_and_completing_makes_room_ready(client: TestClient) -> None:
    board = client.get("/api/rooms").json()
    room_101 = _find_room(board, "101")
    assert room_101["status"] == "occupied"

    # 1. Guest checks out -> room becomes dirty + cleaning task created
    checkout_res = client.post(f"/api/rooms/{room_101['id']}/checkout")
    assert checkout_res.status_code == 200
    dirty_room = checkout_res.json()
    assert dirty_room["status"] == "dirty"
    assert dirty_room["guest_name"] is None
    open_cleaning = [
        t for t in dirty_room["tasks"] if t["kind"] == "cleaning" and t["status"] == "open"
    ]
    assert len(open_cleaning) == 1

    # 2. Completing that cleaning task makes the room ready
    task_id = open_cleaning[0]["id"]
    patch_res = client.patch(f"/api/tasks/{task_id}", json={"status": "completed"})
    assert patch_res.status_code == 200
    payload = patch_res.json()
    assert payload["task"]["status"] == "completed"
    assert payload["room"]["status"] == "ready"
    assert payload["room"]["last_cleaned_at"] is not None

    # 3. Reopening that cleaning task moves room back to dirty
    reopen_res = client.patch(f"/api/tasks/{task_id}", json={"status": "open"})
    assert reopen_res.status_code == 200
    assert reopen_res.json()["room"]["status"] == "dirty"

    # 4. Mark room cleaned action completes open cleaning tasks and moves to ready
    cleaned_res = client.post(f"/api/rooms/{room_101['id']}/mark-cleaned")
    assert cleaned_res.status_code == 200
    assert cleaned_res.json()["status"] == "ready"


def test_completing_guest_request_does_not_mark_occupied_room_ready(client: TestClient) -> None:
    board = client.get("/api/rooms").json()
    room_104 = _find_room(board, "104")
    assert room_104["status"] == "occupied"
    request_task = next(t for t in room_104["tasks"] if t["kind"] == "guest_request")

    res = client.patch(f"/api/tasks/{request_task['id']}", json={"status": "completed"})
    assert res.status_code == 200
    assert res.json()["room"]["status"] == "occupied"


def test_multiple_cleaning_tasks_require_all_completed_before_ready(client: TestClient) -> None:
    board = client.get("/api/rooms").json()
    room_102 = _find_room(board, "102")
    assert room_102["status"] == "dirty"

    # Add a second cleaning task on 102
    add_res = client.post(
        f"/api/rooms/{room_102['id']}/tasks",
        json={"title": "Deep shampoo carpet", "kind": "cleaning"},
    )
    assert add_res.status_code == 201
    second_task_id = add_res.json()["id"]

    first_task = next(t for t in room_102["tasks"] if t["kind"] == "cleaning")
    # Complete first cleaning task -> still dirty because second is open
    res1 = client.patch(f"/api/tasks/{first_task['id']}", json={"status": "completed"})
    assert res1.status_code == 200
    assert res1.json()["room"]["status"] == "dirty"

    # Complete second cleaning task -> now ready
    res2 = client.patch(f"/api/tasks/{second_task_id}", json={"status": "completed"})
    assert res2.status_code == 200
    assert res2.json()["room"]["status"] == "ready"


def test_assign_cleaner_updates_room_and_open_tasks(client: TestClient) -> None:
    board = client.get("/api/rooms").json()
    room_105 = _find_room(board, "105")
    assert room_105["assigned_cleaner"] is None

    res = client.patch(
        f"/api/rooms/{room_105['id']}/cleaner",
        json={"cleaner": "  Priya Nair  "},
    )
    assert res.status_code == 200
    updated = res.json()
    assert updated["assigned_cleaner"] == "Priya Nair"
    assert all(t["assigned_to"] == "Priya Nair" for t in updated["tasks"] if t["status"] == "open")

    # Clear cleaner
    clear_res = client.patch(f"/api/rooms/{room_105['id']}/cleaner", json={"cleaner": "   "})
    assert clear_res.status_code == 200
    assert clear_res.json()["assigned_cleaner"] is None


def test_invalid_transitions_and_validation_errors(client: TestClient) -> None:
    board = client.get("/api/rooms").json()
    room_101 = _find_room(board, "101")  # occupied
    room_102 = _find_room(board, "102")  # dirty
    room_103 = _find_room(board, "103")  # ready

    # Cannot mark occupied room cleaned
    assert client.post(f"/api/rooms/{room_101['id']}/mark-cleaned").status_code == 409
    # Cannot check out dirty or ready room
    assert client.post(f"/api/rooms/{room_102['id']}/checkout").status_code == 409
    assert client.post(f"/api/rooms/{room_103['id']}/checkout").status_code == 409
    # Cannot check into dirty or occupied room
    assert client.post(f"/api/rooms/{room_102['id']}/checkin").status_code == 409
    assert client.post(f"/api/rooms/{room_101['id']}/checkin").status_code == 409
    # Can check into ready room
    checkin_res = client.post(f"/api/rooms/{room_103['id']}/checkin", json={"guest_name": "Ada Lovelace"})
    assert checkin_res.status_code == 200
    assert checkin_res.json()["status"] == "occupied"
    assert checkin_res.json()["guest_name"] == "Ada Lovelace"
    # Not found errors
    assert client.get("/api/rooms/99999").status_code == 404
    assert client.patch("/api/tasks/99999", json={"status": "completed"}).status_code == 404
    # Validation error for blank task
    assert client.post(f"/api/rooms/{room_101['id']}/tasks", json={"title": "   ", "kind": "note"}).status_code == 422


def test_priority_rooms_with_guest_arriving_today_sort_first_and_update_on_lifecycle(
    client: TestClient,
) -> None:
    board = client.get("/api/rooms").json()
    dirty_rooms = [r for r in board["rooms"] if r["status"] == "dirty"]
    # Seed marks 105 (+2h) and 202 (+4h) as arriving_today=True, while 102 is False
    assert [r["room_number"] for r in dirty_rooms] == ["105", "202", "102"]
    assert board["summary"]["arriving_today"] == 4

    # Promote 102 to arriving today with earliest ETA -> moves to very front of Dirty!
    room_102 = _find_room(board, "102")
    prio_res = client.patch(
        f"/api/rooms/{room_102['id']}/priority",
        json={
            "arriving_today": True,
            "next_arrival_at": "2026-12-14T01:00:00Z",
            "next_guest_name": "Priority Guest",
        },
    )
    assert prio_res.status_code == 200
    assert prio_res.json()["arriving_today"] is True

    updated_board = client.get("/api/rooms").json()
    updated_dirty = [r for r in updated_board["rooms"] if r["status"] == "dirty"]
    assert updated_dirty[0]["room_number"] == "102"

    # Check out room 101 (which has arriving_today=True) -> preserves arrival priority in Dirty
    room_101 = _find_room(updated_board, "101")
    assert room_101["arriving_today"] is True
    checkout_101 = client.post(f"/api/rooms/{room_101['id']}/checkout").json()
    assert checkout_101["status"] == "dirty"
    assert checkout_101["arriving_today"] is True

    # Mark room 102 cleaned -> ready, then check in -> clears arriving_today and inherits next_guest_name
    client.post(f"/api/rooms/{room_102['id']}/mark-cleaned")
    checkin_102 = client.post(f"/api/rooms/{room_102['id']}/checkin", json={}).json()
    assert checkin_102["status"] == "occupied"
    assert checkin_102["arriving_today"] is False
    assert checkin_102["guest_name"] == "Priority Guest"
