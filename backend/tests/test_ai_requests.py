from __future__ import annotations

import json

import httpx
import respx
from fastapi.testclient import TestClient


OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions"


@respx.mock
def test_ai_request_parses_reasoning_wrapped_json_and_creates_tasks_and_notes(
    client: TestClient,
) -> None:
    llm_body = {
        "choices": [
            {
                "message": {
                    "content": (
                        "<think>Guest in 101 wants extra towels and to skip cleaning.</think>\n"
                        "```json\n"
                        + json.dumps(
                            {
                                "room_number": "101",
                                "confidence": 0.94,
                                "needs_review": False,
                                "review_reason": None,
                                "items": [
                                    {"title": "Deliver extra towels", "kind": "guest_request"},
                                    {"title": "Skip cleaning today", "kind": "note"},
                                ],
                            }
                        )
                        + "\n```"
                    )
                }
            }
        ]
    }
    respx.post(OPENROUTER_ENDPOINT).mock(return_value=httpx.Response(200, json=llm_body))

    res = client.post(
        "/api/guest-requests",
        json={
            "message": "Can I have extra towels, and please skip cleaning today.",
            "room_number": "101",
        },
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "applied"
    assert body["resolved_room_number"] == "101"
    assert len(body["created_tasks"]) == 2
    assert {t["kind"] for t in body["created_tasks"]} == {"guest_request", "note"}

    # Confirm tasks appear on the board for room 101
    board = client.get("/api/rooms").json()
    room_101 = next(r for r in board["rooms"] if r["room_number"] == "101")
    titles = {t["title"] for t in room_101["tasks"]}
    assert "Deliver extra towels" in titles
    assert "Skip cleaning today" in titles


@respx.mock
def test_ai_fallback_model_succeeds_when_primary_model_fails(client: TestClient) -> None:
    fallback_payload = {
        "choices": [
            {
                "message": {
                    "content": json.dumps(
                        {
                            "room_number": "204",
                            "confidence": 0.89,
                            "needs_review": False,
                            "items": [{"title": "Bring two firm pillows", "kind": "guest_request"}],
                        }
                    )
                }
            }
        ]
    }

    route = respx.post(OPENROUTER_ENDPOINT)
    route.side_effect = [
        httpx.Response(503, text="Primary model rate-limited"),
        httpx.Response(200, json=fallback_payload),
    ]

    res = client.post(
        "/api/guest-requests",
        json={"message": "Room 204 needs two firm pillows."},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "applied"
    assert data["resolved_room_number"] == "204"
    assert data["llm_model"] == "nvidia/nemotron-3-ultra-550b-a55b:free"


@respx.mock
def test_low_confidence_or_unknown_room_routes_to_staff_review_and_resolves(
    client: TestClient,
) -> None:
    # Even if LLM says high confidence for nonexistent room 999, backend guard must catch it
    respx.post(OPENROUTER_ENDPOINT).mock(
        return_value=httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "room_number": "999",
                                    "confidence": 0.95,
                                    "needs_review": False,
                                    "items": [{"title": "Extra blankets", "kind": "guest_request"}],
                                }
                            )
                        }
                    }
                ]
            },
        )
    )

    res = client.post(
        "/api/guest-requests",
        json={"message": "Drop off extra blankets to room 999"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "needs_review"
    assert "999" in body["review_reason"]
    assert body["created_tasks"] == []

    # Check board summary increments needs_review
    board = client.get("/api/rooms").json()
    assert board["summary"]["needs_review"] == 1
    room_103 = next(r for r in board["rooms"] if r["room_number"] == "103")

    # Staff reviews and resolves it to room 103
    resolve_res = client.post(
        f"/api/guest-requests/{body['id']}/resolve",
        json={
            "action": "approve",
            "room_id": room_103["id"],
            "items": [{"title": "Deliver extra blankets", "kind": "guest_request"}],
        },
    )
    assert resolve_res.status_code == 200
    resolved = resolve_res.json()
    assert resolved["status"] == "resolved"
    assert resolved["resolved_room_number"] == "103"
    assert len(resolved["created_tasks"]) == 1

    # Needs review count drops back to 0
    assert client.get("/api/rooms").json()["summary"]["needs_review"] == 0
    # Re-resolving returns 409
    assert (
        client.post(
            f"/api/guest-requests/{body['id']}/resolve",
            json={"action": "dismiss"},
        ).status_code
        == 409
    )


@respx.mock
def test_both_llms_failing_never_loses_guest_request(client: TestClient) -> None:
    respx.post(OPENROUTER_ENDPOINT).mock(return_value=httpx.Response(500, text="Upstream outage"))

    res = client.post(
        "/api/guest-requests",
        json={"message": "Need fresh towels in 101 please", "room_number": "101"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "needs_review"
    assert body["raw_text"] == "Need fresh towels in 101 please"
    assert body["resolved_room_number"] == "101"

    queue = client.get("/api/guest-requests?status=needs_review").json()
    assert len(queue) == 1
    assert queue[0]["id"] == body["id"]

    # Dismissing works cleanly
    dismiss_res = client.post(
        f"/api/guest-requests/{body['id']}/resolve",
        json={"action": "dismiss", "note": "Handled over phone"},
    )
    assert dismiss_res.status_code == 200
    assert dismiss_res.json()["status"] == "dismissed"


@respx.mock
def test_guest_in_101_mistakenly_entering_208_or_conflicting_room_goes_to_review(
    client: TestClient,
) -> None:
    def _llm_resp(room_num: str | None) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "room_number": room_num,
                                    "confidence": 0.92,
                                    "needs_review": False,
                                    "off_topic": False,
                                    "items": [{"title": "Deliver extra towels", "kind": "guest_request"}],
                                }
                            )
                        }
                    }
                ]
            },
        )

    route = respx.post(OPENROUTER_ENDPOINT)
    route.side_effect = [
        _llm_resp("101"),  # Case 1: LLM ignores "208" in text and echoes hint "101"
        _llm_resp("103"),  # Case 2: LLM obeys hint "103" (vacant Ready room)
        _llm_resp("204"),  # Case 3: LLM extracts "204" from text conflicting with UI "101"
    ]

    # Case 1: Guest selected 101 in UI but mistakenly typed Room 208 in message
    res = client.post(
        "/api/guest-requests",
        json={"message": "I am in room 208, please bring extra towels.", "room_number": "101"},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "needs_review"
    assert "208" in body["review_reason"]
    assert body["created_tasks"] == []

    # Case 2: Guest mistakenly selected vacant Ready room 103 in UI
    res2 = client.post(
        "/api/guest-requests",
        json={"message": "Please bring extra towels.", "room_number": "103"},
    )
    assert res2.status_code == 201
    body2 = res2.json()
    assert body2["status"] == "needs_review"
    assert "unoccupied" in body2["review_reason"].lower()

    # Case 3: Guest selected Room 101 in UI but typed Room 204 in text (conflicting valid rooms)
    res3 = client.post(
        "/api/guest-requests",
        json={"message": "Send towels to room 204 please.", "room_number": "101"},
    )
    assert res3.status_code == 201
    body3 = res3.json()
    assert body3["status"] == "needs_review"
    assert "Room conflict" in body3["review_reason"]


@respx.mock
def test_off_topic_general_knowledge_queries_are_ignored_without_answering(
    client: TestClient,
) -> None:
    # Case 1: Deterministic guardrail blocks "What is the capital city of Japan?" immediately (even if room 101 selected)
    res = client.post(
        "/api/guest-requests",
        json={"message": "What is the capital city of Japan?", "room_number": "101"},
    )
    assert res.status_code == 201
    data = res.json()
    assert data["status"] == "rejected"
    assert data["created_tasks"] == []
    assert "tokyo" not in (data["review_reason"] or "").lower()
    assert "hotel" in (data["review_reason"] or "").lower()

    # Case 2: LLM itself rejects subtle off-topic query via off_topic=true
    respx.post(OPENROUTER_ENDPOINT).mock(
        return_value=httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "room_number": None,
                                    "confidence": 0.0,
                                    "needs_review": False,
                                    "off_topic": True,
                                    "review_reason": "Ignored off-topic query.",
                                    "items": [],
                                }
                            )
                        }
                    }
                ]
            },
        )
    )
    res2 = client.post(
        "/api/guest-requests",
        json={"message": "Can you recommend a good sci-fi movie to watch tonight?"},
    )
    assert res2.status_code == 201
    assert res2.json()["status"] == "rejected"
    assert res2.json()["created_tasks"] == []

