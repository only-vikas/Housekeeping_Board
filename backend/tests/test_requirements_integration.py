from __future__ import annotations

import json

import httpx
import respx
from fastapi.testclient import TestClient


OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


@respx.mock
def test_end_to_end_core_requirements_journey(client: TestClient) -> None:
    """
    Full end-to-end integration test verifying every core requirement in one connected flow:
    1. Starts with 10 seeded rooms including 101, 102, 103 grouped by occupied, dirty, ready.
    2. Checking out an occupied room (101) makes it dirty and creates a cleaning task.
    3. Assigning a cleaner updates room + open cleaning task; completing that task makes room ready.
    4. Guest AI request ("Can I have extra towels, and please skip cleaning today.") creates
       tasks/notes on the right room visible on the board.
    5. Unclear request or LLM outage routes safely to staff review queue without losing/making up data,
       and staff review resolves it onto the board.
    6. Off-topic general-knowledge questions are ignored without answering or creating tasks.
    """
    # 1. Verify initial 10 rooms including 101, 102, 103 across all 3 statuses
    board = client.get("/api/rooms").json()
    assert board["summary"]["total_rooms"] == 10
    rooms_by_num = {r["room_number"]: r for r in board["rooms"]}
    assert {"101", "102", "103"}.issubset(rooms_by_num.keys())
    assert {r["status"] for r in board["rooms"]} == {"occupied", "dirty", "ready"}
    room_101 = rooms_by_num["101"]
    room_104 = rooms_by_num["104"]

    # 2. Check guest out of 101 -> becomes dirty + cleaning task created
    after_checkout = client.post(f"/api/rooms/{room_101['id']}/checkout").json()
    assert after_checkout["status"] == "dirty"
    cleaning_tasks = [
        t for t in after_checkout["tasks"] if t["kind"] == "cleaning" and t["status"] == "open"
    ]
    assert len(cleaning_tasks) == 1

    # 3. Assign cleaner & complete the cleaning task -> room becomes ready
    assigned = client.patch(
        f"/api/rooms/{room_101['id']}/cleaner", json={"cleaner": "Priya Nair"}
    ).json()
    assert assigned["assigned_cleaner"] == "Priya Nair"
    completed = client.patch(
        f"/api/tasks/{cleaning_tasks[0]['id']}", json={"status": "completed"}
    ).json()
    assert completed["room"]["status"] == "ready"

    # 4. Guest AI request on occupied room 104: "Can I have extra towels, and please skip cleaning today."
    respx.post(OPENROUTER_ENDPOINT).mock(
        return_value=httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "room_number": "104",
                                    "confidence": 0.93,
                                    "needs_review": False,
                                    "off_topic": False,
                                    "items": [
                                        {"title": "Deliver extra towels", "kind": "guest_request"},
                                        {"title": "Skip cleaning today", "kind": "note"},
                                    ],
                                }
                            )
                        }
                    }
                ]
            },
        )
    )
    ai_ok = client.post(
        "/api/guest-requests",
        json={
            "message": "Can I have extra towels, and please skip cleaning today.",
            "room_number": "104",
        },
    )
    assert ai_ok.status_code == 201
    assert ai_ok.json()["status"] == "applied"
    refreshed_104 = client.get(f"/api/rooms/{room_104['id']}").json()
    titles_104 = {t["title"] for t in refreshed_104["tasks"]}
    assert "Deliver extra towels" in titles_104
    assert "Skip cleaning today" in titles_104

    # 5. LLM failure on ambiguous request -> queued safely for staff review, then resolved
    respx.post(OPENROUTER_ENDPOINT).mock(return_value=httpx.Response(503, text="Service unavailable"))
    failed_req = client.post(
        "/api/guest-requests",
        json={"message": "Need an iron and ironing board please"},
    )
    assert failed_req.status_code == 201
    req_data = failed_req.json()
    assert req_data["status"] == "needs_review"
    assert req_data["created_tasks"] == []

    resolved = client.post(
        f"/api/guest-requests/{req_data['id']}/resolve",
        json={
            "action": "approve",
            "room_id": room_104["id"],
            "items": [{"title": "Deliver iron and ironing board", "kind": "guest_request"}],
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["status"] == "resolved"

    # 6. General-knowledge off-topic question is ignored cleanly
    off_topic = client.post(
        "/api/guest-requests",
        json={"message": "What is the capital city of Japan?", "room_number": "104"},
    )
    assert off_topic.status_code == 201
    assert off_topic.json()["status"] == "rejected"
    assert off_topic.json()["created_tasks"] == []
