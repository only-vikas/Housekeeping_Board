# Alpha_Butler

A calm, mobile-first hotel housekeeping ledger and AI guest-request triage board built with **React + TypeScript + Framer Motion** and **FastAPI + SQLAlchemy 2.0 + PostgreSQL (Neon)**.

Visit here : https://housekeeping-board-7qw7.onrender.com/


---

## Key Features

### 1. Brand Identity & Welcome Experience
- **Alpha_Butler Emblem & Favicon:** Features the bespoke chamfered brass-bordered concierge bell logo (`Fraunces` wordmark + vector/PNG favicon).
- **Hotel Door Welcome Intro (< 4s):** Opens with a first-glimpse reveal of the **Alpha_Butler** logo, followed by three lighthearted housekeeping status lines and a brass progress bar over 3D-perspective swinging hotel double doors that automatically unlock into the **All Rooms** board without authentication or button clicks.
- **Interactive Housekeeping Fork Cursor:** On desktop fine-pointer devices, replaces the generic arrow with a custom fork-style housekeeping cursor (`HousekeepingCursor`) that reacts smoothly to left clicks (tap & emerald ripple), right clicks (polish spin & amber pulse), and scroll up/down gestures without disturbing the background UI.

### 2. Live Room Status Board (`Occupied` · `Dirty` · `Ready`)
- **Desktop Ledger View:** 3-column layout mirroring how a room moves (`Occupied → Dirty → Ready`) with live counts.
- **Mobile-First Experience:** Responsive single-column view with segmented status filter pills, 44px+ touch targets, a bottom thumb action dock (`Guest Request` & `Review`), and a drag-to-dismiss **Room Detail Bottom Sheet**.
- **Framer Motion Choreography:** Shared-element `layoutId` transitions glide room cards smoothly across columns as statuses change, paired with spring-physics drawers, SVG checkmark path animations, and `prefers-reduced-motion` support.
- **Pre-Seeded Property Data:** Starts idempotently with 10 rooms (`101`–`105`, `201`–`205`) across all three lifecycle states.

### 3. One-or-Two-Tap Housekeeping Workflows
- **Check Out Guest (`Occupied → Dirty`):** Automatically marks the room dirty, clears the guest name, and creates a turnover cleaning task (without creating duplicates).
- **Complete Cleaning (`Dirty → Ready`):** Tap **Mark Cleaned** on the card or check off the room's cleaning task(s) inside the detail sheet to verify the room as `Ready` with a timestamp.
- **Check In Guest (`Ready → Occupied`):** Transition inspected rooms back to `Occupied` with an optional guest name.
- **Cleaner Assignment & Task Management:** Assign or unassign cleaners (`Maya Lin`, `Mateo Cruz`, `Priya Nair`, `Samir Patel`, or custom staff names) and add, toggle, or delete `Cleaning`, `Guest Request`, and `Note` items.
- **State Integrity:** Invalid transitions return clear `409 Conflict` errors; loading, empty, and error states with retry are handled throughout.

### 4. Priority Arrival Ordering (`Arriving Today`)
- **Priority First:** Rooms marked with a guest arriving today (`arriving_today = true`) automatically float to the top of each column (`Occupied`, `Dirty`, `Ready`), ordered by earliest expected arrival time (`next_arrival_at`).
- **One-Tap Filtering & Controls:** Filter the board to **Arriving Today** in one tap from the status bar, or toggle `Mark Arriving Today` with an optional incoming guest name inside any room's detail sheet (`PATCH /api/rooms/{id}/priority`).
- **Smart Lifecycle Rules:** Checking a guest out preserves same-day `arriving_today` priority so urgent turnovers immediately surface at the top of `Dirty`; checking the arriving guest in automatically clears the arrival flag.

### 5. AI Concierge Triage & Staff Review Queue
- **Natural-Language Parsing:** Converts guest messages such as:
  > *"Can I have extra towels, and please skip cleaning today."*
  into structured tasks (`Deliver extra towels` · `Guest Request`) and notes (`Skip cleaning today` · `Note`) on the target room.
- **Resilient Dual-Model Pipeline:** Calls the primary OpenRouter NVIDIA model (`nvidia/nemotron-3.5-super-vl:free`) with automatic failover to the secondary model (`nvidia/nemotron-3-ultra-550b-a55b:free`), parsing reasoning-wrapped JSON cleanly.
- **Zero Silent Loss & Room Safety Guardrails:**
  - Requests with low confidence (`< AI_CONFIDENCE_THRESHOLD`), missing/ambiguous room numbers, nonexistent rooms (e.g. mistyping `208`), room selection conflicts, vacant-room mismatches, or LLM/network outages are **never guessed or dropped**—they are saved to the **Staff Review Queue** (`needs_review`) where staff can assign the right room, edit items, approve, or dismiss in one tap.
- **Strict Hotel-Only Domain Guardrail:** Off-topic or general-knowledge queries (e.g. *"What is the capital city of Japan?"*) are ignored immediately (`rejected`) with a hotel-only prompt rather than answered or added to room boards.

---

## Architecture & Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, Framer Motion, Lucide Icons |
| **Backend** | Python, FastAPI, Pydantic v2, SQLAlchemy 2.0, `psycopg` v3, `httpx` |
| **Database** | Neon PostgreSQL (PgBouncer-compatible URL normalization) with automatic SQLite fallback |
| **AI Provider** | OpenRouter Chat Completions API (Primary + Fallback NVIDIA Nemotron models) |
| **Testing** | `pytest` + `respx` (backend integration & AI guardrail tests), `Vitest` + React Testing Library (frontend UI workflow tests) |

### Project Structure

```text
housekeeping-board/
├── .env.example          # Safe environment variable template
├── .gitignore            # Excludes .env, .venv, node_modules, local DBs, build artifacts
├── README.md
├── backend/
│   ├── app/
│   │   ├── config.py     # Settings & Neon PgBouncer URL normalizer
│   │   ├── database.py   # SQLAlchemy engine & idempotent column migration
│   │   ├── main.py       # FastAPI app, lifespan seeding, CORS, exception handlers
│   │   ├── models.py     # Room, Task, GuestRequest ORM models
│   │   ├── schemas.py    # Pydantic request/response schemas
│   │   ├── seed.py       # Idempotent 10-room seed (101–205)
│   │   ├── routers/      # health, rooms, tasks, ai_requests
│   │   └── services/     # room_service & ai_service
│   ├── tests/            # pytest integration & edge-case suites
│   └── requirements.txt
└── frontend/
    ├── public/           # favicon.svg & alpha-butler-logo.png
    ├── src/
    │   ├── api.ts        # Typed API client with error extraction
    │   ├── App.tsx       # Main board, filters, mobile dock, toast orchestration
    │   ├── components/   # AlphaButlerLogo, WelcomeDoorIntro, HousekeepingCursor, RoomCard, RoomDetailSheet, GuestRequestSheet, ReviewQueueSheet
    │   └── __tests__/    # Vitest end-to-end UI workflow tests
    └── package.json
```

---

## API Endpoints Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Database connectivity, room count, and AI config status |
| `GET` | `/api/rooms` | Full board (`rooms`, `summary` counts, `cleaners` roster) |
| `POST` | `/api/rooms/{id}/checkout` | Mark `occupied → dirty` and create turnover cleaning task |
| `POST` | `/api/rooms/{id}/mark-cleaned` | Complete cleaning tasks and move `dirty → ready` |
| `POST` | `/api/rooms/{id}/checkin` | Check guest into a `ready` room (`ready → occupied`) |
| `PATCH` | `/api/rooms/{id}/cleaner` | Assign or clear room cleaner |
| `PATCH` | `/api/rooms/{id}/priority` | Toggle `arriving_today` priority, ETA, and incoming guest name |
| `POST` | `/api/rooms/{id}/tasks` | Add a `cleaning`, `guest_request`, or `note` item |
| `PATCH` | `/api/tasks/{id}` | Toggle task completion (auto-readies room on last cleaning task) |
| `POST` | `/api/guest-requests` | Triage guest message via AI + domain & room safety guards |
| `GET` | `/api/guest-requests` | List review queue and processed request history |
| `POST` | `/api/guest-requests/{id}/resolve` | Staff approves (with optional edits) or dismisses a review item |

---

## Local Setup

### 1. Environment Variables
Copy `.env.example` to `.env` at the repository root and fill in your PostgreSQL connection string (`DATABASE_URL`) and OpenRouter API keys (`OPENROUTER_API_KEY`, `OPENROUTER_FALLBACK_API_KEY`). Never commit `.env`.

### 2. Backend Setup
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 3. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
If your backend runs on a custom port (e.g. `8010`), set `VITE_API_TARGET=http://127.0.0.1:8010` before `npm run dev`.

---

## Running Tests

```bash
# Backend integration & AI guardrail tests (isolated temporary SQLite DB)
cd backend
pytest -v

# Frontend TypeScript check, production build, and UI workflow tests
cd frontend
npm run build
npm test
```

---

## Deployment

### Option A: Single-Service Deploy (Render / Railway / Fly.io)
Build the frontend first (`cd frontend && npm ci && npm run build`) and start the backend (`cd backend && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}`). FastAPI automatically serves `frontend/dist` for non-`/api/*` routes when present.

### Option B: Separate Frontend (Vercel / Netlify) + Backend (Render / Railway)
1. Deploy `backend/` with `DATABASE_URL`, `OPENROUTER_API_KEY`, `OPENROUTER_FALLBACK_API_KEY`, and `ALLOWED_ORIGINS` set to your frontend URL.
2. Deploy `frontend/` with `VITE_API_BASE_URL` pointing to your backend service URL (and run `npm run build`).


---

## Screenshots & Feature Walkthrough

| 1. Welcome Door Intro | 2. Room Operations Board | 3. AI Concierge Triage | 4. Staff Review Queue |
| :---: | :---: | :---: | :---: |
| ![Welcome Door Intro](docs/screenshots/welcome-door-intro.jpg) | ![Room Operations Board](docs/screenshots/room-operations-board.jpg) | ![AI Concierge Triage](docs/screenshots/ai-concierge-triage.png) | ![Staff Review Queue](docs/screenshots/staff-review-queue.png) |
| **3D Hotel Door Opening (< 4s)**<br/>Auto-loading welcome screen with progress bar, lighthearted housekeeping copy, and zero-click transition directly into the live board. | **Grouped Status & Priority Board**<br/>Displays `Occupied`, `Dirty`, and `Ready` columns with `Arriving today` rooms sorted first, AI request pills, cleaner badges, and 1-tap actions. | **Natural-Language Guest Intake**<br/>Converts guest requests into room tasks and notes using OpenRouter NVIDIA models, complete with quick test phrases, status-dot room pills, and hotel-only guardrails. | **Zero-Loss Human Fallback**<br/>Captures low-confidence, room-mismatch, or failed AI requests so staff can assign the right room, edit tasks/notes, approve, or dismiss safely. |

---

## Database Schema & Interaction Design

Alpha_Butler persists all property state in **Neon PostgreSQL** (with automatic local SQLite fallback) across three relational tables: `rooms`, `tasks`, and `guest_requests`.

### Entity-Relationship Diagram

```mermaid
erDiagram
    ROOMS ||--o{ TASKS : "owns (CASCADE)"
    ROOMS ||--o{ GUEST_REQUESTS : "resolved_room_id (SET NULL)"
    GUEST_REQUESTS ||--o{ TASKS : "generates (SET NULL)"

    ROOMS {
        int id PK
        string room_number UK "e.g. 101..205"
        int floor
        string room_type
        string status "occupied | dirty | ready"
        string guest_name
        string assigned_cleaner
        bool arriving_today "Priority sort key"
        datetime next_arrival_at
        string next_guest_name
        datetime last_cleaned_at
        datetime created_at
        datetime updated_at
    }

    TASKS {
        int id PK
        int room_id FK
        string title
        string kind "cleaning | guest_request | note"
        string status "open | completed"
        string source "system | staff | ai"
        string assigned_to
        int source_request_id FK
        datetime created_at
        datetime completed_at
    }

    GUEST_REQUESTS {
        int id PK
        text raw_text
        string room_hint
        string status "applied | needs_review | resolved | dismissed | rejected"
        int resolved_room_id FK
        float confidence
        string llm_model
        text llm_raw_output
        text review_reason
        text proposed_actions_json
        datetime created_at
        datetime resolved_at
    }
```

### Database Interaction Flow

```mermaid
flowchart LR
    UI["React Dashboard & Mobile Sheet"] --> API["FastAPI Services"]

    subgraph RoomLifecycle["Room & Task Transactions"]
        API -->|"Check Out"| CO["Set rooms.status = dirty\nInsert open cleaning task"]
        API -->|"Complete Cleaning Task / Mark Cleaned"| CL["Set tasks.status = completed\nIf 0 open cleaning tasks: rooms.status = ready"]
        API -->|"Assign Cleaner / Toggle Priority"| PR["Update rooms.assigned_cleaner or arriving_today\nSync open tasks.assigned_to"]
    end

    subgraph AITriage["AI Triage & Review Persistence"]
        API -->|"Guest Message"| GD{"Off-topic?\n(e.g. trivia)"}
        GD -->|"Yes"| REJ["Insert guest_requests\nstatus = rejected (0 tasks)"]
        GD -->|"No"| LLM["Primary & Fallback OpenRouter LLM\n+ Room & Confidence Guards"]
        LLM -->|"High Confidence & Valid Occupied Room"| APP["Insert guest_requests (applied)\nInsert tasks (source = ai)"]
        LLM -->|"Unclear / Wrong Room / LLM Outage"| REV["Insert guest_requests (needs_review)\nPreserve raw text & draft"]
        REV -->|"Staff Approves in Review Queue"| RES["Update guest_requests (resolved)\nInsert verified tasks (source = staff)"]
    end

    CO --> DB[("Neon PostgreSQL")]
    CL --> DB
    PR --> DB
    REJ --> DB
    APP --> DB
    REV --> DB
    RES --> DB
```
