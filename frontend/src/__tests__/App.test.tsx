import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { BoardResponse, GuestRequestItem, Room } from '../types'

function makeRooms(): Room[] {
  const now = '2026-12-13T10:00:00Z'
  return [
    {
      id: 1,
      room_number: '101',
      floor: 1,
      room_type: 'Deluxe King',
      status: 'occupied',
      guest_name: 'Claire Vance',
      assigned_cleaner: 'Maya Lin',
      arriving_today: false,
      next_arrival_at: null,
      next_guest_name: null,
      last_cleaned_at: now,
      last_booking_event_at: null,
      created_at: now,
      updated_at: now,
      tasks: [],
    },
    {
      id: 2,
      room_number: '102',
      floor: 1,
      room_type: 'Standard Queen',
      status: 'dirty',
      guest_name: null,
      assigned_cleaner: 'Mateo Cruz',
      arriving_today: false,
      next_arrival_at: null,
      next_guest_name: null,
      last_cleaned_at: now,
      last_booking_event_at: null,
      created_at: now,
      updated_at: now,
      tasks: [
        {
          id: 11,
          room_id: 2,
          title: 'Full turnover clean',
          kind: 'cleaning',
          status: 'open',
          source: 'system',
          assigned_to: 'Mateo Cruz',
          source_request_id: null,
          created_at: now,
          completed_at: null,
        },
      ],
    },
    {
      id: 3,
      room_number: '103',
      floor: 1,
      room_type: 'Garden Terrace',
      status: 'ready',
      guest_name: null,
      assigned_cleaner: 'Priya Nair',
      arriving_today: true,
      next_arrival_at: '2026-12-13T14:00:00Z',
      next_guest_name: "Liam O'Connor",
      last_cleaned_at: now,
      last_booking_event_at: null,
      created_at: now,
      updated_at: now,
      tasks: [],
    },
  ]
}

function buildBoard(rooms: Room[], needsReviewCount = 0): BoardResponse {
  return {
    rooms,
    cleaners: ['Maya Lin', 'Mateo Cruz', 'Priya Nair', 'Samir Patel'],
    summary: {
      occupied: rooms.filter((r) => r.status === 'occupied').length,
      dirty: rooms.filter((r) => r.status === 'dirty').length,
      ready: rooms.filter((r) => r.status === 'ready').length,
      arriving_today: rooms.filter((r) => r.arriving_today).length,
      needs_review: needsReviewCount,
      total_rooms: rooms.length,
    },
  }
}

describe('Housekeeping Board UI workflows', () => {
  let roomsState: Room[]
  let reviewQueue: GuestRequestItem[]

  beforeEach(() => {
    roomsState = makeRooms()
    reviewQueue = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        const method = (init?.method ?? 'GET').toUpperCase()

        if (url === '/api/rooms' && method === 'GET') {
          const pending = reviewQueue.filter((r) => r.status === 'needs_review').length
          return new Response(JSON.stringify(buildBoard(roomsState, pending)), { status: 200 })
        }

        if (url === '/api/rooms/1/checkout' && method === 'POST') {
          roomsState = roomsState.map((r) =>
            r.id === 1
              ? {
                  ...r,
                  status: 'dirty',
                  guest_name: null,
                  tasks: [
                    {
                      id: 99,
                      room_id: 1,
                      title: 'Full turnover clean',
                      kind: 'cleaning',
                      status: 'open',
                      source: 'system',
                      assigned_to: r.assigned_cleaner,
                      source_request_id: null,
                      created_at: new Date().toISOString(),
                      completed_at: null,
                    },
                  ],
                }
              : r,
          )
          return new Response(JSON.stringify(roomsState.find((r) => r.id === 1)), { status: 200 })
        }

        if (url === '/api/rooms/2/mark-cleaned' && method === 'POST') {
          roomsState = roomsState.map((r) =>
            r.id === 2
              ? {
                  ...r,
                  status: 'ready',
                  tasks: r.tasks.map((t) => ({ ...t, status: 'completed' })),
                }
              : r,
          )
          return new Response(JSON.stringify(roomsState.find((r) => r.id === 2)), { status: 200 })
        }

        if (url === '/api/rooms/2/cleaner' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body ?? '{}'))
          roomsState = roomsState.map((r) =>
            r.id === 2 ? { ...r, assigned_cleaner: body.cleaner } : r,
          )
          return new Response(JSON.stringify(roomsState.find((r) => r.id === 2)), { status: 200 })
        }

        if (url === '/api/rooms/2/priority' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body ?? '{}'))
          roomsState = roomsState.map((r) =>
            r.id === 2
              ? {
                  ...r,
                  arriving_today: Boolean(body.arriving_today),
                  next_arrival_at: body.next_arrival_at ?? null,
                  next_guest_name: body.next_guest_name ?? null,
                }
              : r,
          )
          return new Response(JSON.stringify(roomsState.find((r) => r.id === 2)), { status: 200 })
        }

        if (url === '/api/booking-events' && method === 'GET') {
          return new Response(JSON.stringify([]), { status: 200 })
        }

        if (url === '/api/tasks/11' && method === 'PATCH') {
          const body = JSON.parse(String(init?.body ?? '{}'))
          roomsState = roomsState.map((r) => {
            if (r.id !== 2) return r
            const updatedTasks = r.tasks.map((t) =>
              t.id === 11 ? { ...t, status: body.status } : t,
            )
            return {
              ...r,
              status: body.status === 'completed' ? 'ready' : 'dirty',
              tasks: updatedTasks,
            }
          })
          const updatedRoom = roomsState.find((r) => r.id === 2)!
          return new Response(
            JSON.stringify({ task: updatedRoom.tasks[0], room: updatedRoom }),
            { status: 200 },
          )
        }

        if (url === '/api/booking-events' && method === 'POST') {
          roomsState = roomsState.map((r) =>
            r.room_number === '101'
              ? { ...r, status: 'dirty', guest_name: null }
              : r.room_number === '102'
                ? { ...r, status: 'occupied', guest_name: 'Checked-in Guest' }
                : r,
          )
          return new Response(
            JSON.stringify({
              processed: 4,
              applied: 2,
              duplicates_ignored: 1,
              stale_ignored: 1,
              errors: [],
              results: [
                {
                  event_id: 'e1',
                  type: 'checkout',
                  room: '101',
                  occurred_at: '2027-01-10T10:00:00Z',
                  outcome: 'applied',
                  detail: 'Checked out room 101',
                },
                {
                  event_id: 'e1',
                  type: 'checkout',
                  room: '101',
                  occurred_at: '2027-01-10T10:00:00Z',
                  outcome: 'duplicate_ignored',
                  detail: 'Duplicate ignored',
                },
                {
                  event_id: 'e2',
                  type: 'checkin',
                  room: '102',
                  occurred_at: '2027-01-10T14:00:00Z',
                  outcome: 'applied',
                  detail: 'Checked in room 102',
                },
                {
                  event_id: 'e3',
                  type: 'checkout',
                  room: '102',
                  occurred_at: '2027-01-10T09:00:00Z',
                  outcome: 'stale_ignored',
                  detail: 'Stale out-of-order ignored',
                },
              ],
            }),
            { status: 200 },
          )
        }

        if (url === '/api/guest-requests' && method === 'POST') {
          const body = JSON.parse(String(init?.body ?? '{}'))
          if (String(body.message).toLowerCase().includes('capital city of japan')) {
            const rejectedItem: GuestRequestItem = {
              id: 502,
              raw_text: body.message,
              room_hint: null,
              status: 'rejected',
              resolved_room_id: null,
              resolved_room_number: null,
              confidence: 0,
              llm_model: 'domain-guardrail',
              review_reason:
                'Ignored off-topic query. This assistant only handles hotel, room, and housekeeping requests for this property.',
              proposed_actions: [],
              created_tasks: [],
              created_at: new Date().toISOString(),
              resolved_at: new Date().toISOString(),
            }
            return new Response(JSON.stringify(rejectedItem), { status: 201 })
          }
          if (String(body.message).toLowerCase().includes('sparkling water')) {
            const pendingItem: GuestRequestItem = {
              id: 501,
              raw_text: body.message,
              room_hint: null,
              status: 'needs_review',
              resolved_room_id: null,
              resolved_room_number: null,
              confidence: 0.4,
              llm_model: 'nvidia/nemotron-3.5-super-vl:free',
              review_reason: 'No room number could be identified from the request.',
              proposed_actions: [{ title: 'Deliver sparkling water', kind: 'guest_request' }],
              created_tasks: [],
              created_at: new Date().toISOString(),
              resolved_at: null,
            }
            reviewQueue = [pendingItem]
            return new Response(JSON.stringify(pendingItem), { status: 201 })
          }

          const appliedItem: GuestRequestItem = {
            id: 500,
            raw_text: body.message,
            room_hint: '101',
            status: 'applied',
            resolved_room_id: 1,
            resolved_room_number: '101',
            confidence: 0.94,
            llm_model: 'nvidia/nemotron-3.5-super-vl:free',
            review_reason: null,
            proposed_actions: [
              { title: 'Deliver extra towels', kind: 'guest_request' },
              { title: 'Skip cleaning today', kind: 'note' },
            ],
            created_tasks: [
              {
                id: 201,
                room_id: 1,
                title: 'Deliver extra towels',
                kind: 'guest_request',
                status: 'open',
                source: 'ai',
                assigned_to: 'Maya Lin',
                source_request_id: 500,
                created_at: new Date().toISOString(),
                completed_at: null,
              },
              {
                id: 202,
                room_id: 1,
                title: 'Skip cleaning today',
                kind: 'note',
                status: 'open',
                source: 'ai',
                assigned_to: 'Maya Lin',
                source_request_id: 500,
                created_at: new Date().toISOString(),
                completed_at: null,
              },
            ],
            created_at: new Date().toISOString(),
            resolved_at: new Date().toISOString(),
          }
          roomsState = roomsState.map((r) =>
            r.id === 1 ? { ...r, tasks: [...r.tasks, ...appliedItem.created_tasks] } : r,
          )
          return new Response(JSON.stringify(appliedItem), { status: 201 })
        }

        if (url === '/api/guest-requests' && method === 'GET') {
          return new Response(JSON.stringify(reviewQueue), { status: 200 })
        }

        if (url === '/api/guest-requests/501/resolve' && method === 'POST') {
          reviewQueue = reviewQueue.map((item) =>
            item.id === 501
              ? {
                  ...item,
                  status: 'resolved',
                  resolved_room_id: 3,
                  resolved_room_number: '103',
                  created_tasks: [
                    {
                      id: 301,
                      room_id: 3,
                      title: 'Deliver sparkling water',
                      kind: 'guest_request',
                      status: 'open',
                      source: 'staff',
                      assigned_to: 'Priya Nair',
                      source_request_id: 501,
                      created_at: new Date().toISOString(),
                      completed_at: null,
                    },
                  ],
                }
              : item,
          )
          return new Response(JSON.stringify(reviewQueue[0]), { status: 200 })
        }

        return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 })
      }),
    )
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('loads grouped rooms and lets staff check out and mark cleaned in one tap', async () => {
    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    expect(await screen.findByText('101')).toBeInTheDocument()
    const occupiedCol = screen.getByRole('region', { name: 'Occupied rooms' })
    const dirtyCol = screen.getByRole('region', { name: 'Dirty rooms' })
    const readyCol = screen.getByRole('region', { name: 'Ready rooms' })

    expect(within(occupiedCol).getByText('101')).toBeInTheDocument()
    expect(within(dirtyCol).getByText('102')).toBeInTheDocument()
    expect(within(readyCol).getByText('103')).toBeInTheDocument()

    // Check out Room 101 -> moves into Dirty column with cleaning task
    await user.click(within(occupiedCol).getByRole('button', { name: /Check Out/i }))
    await waitFor(() => {
      expect(within(dirtyCol).getByText('101')).toBeInTheDocument()
    })

    // Mark Room 102 cleaned -> moves into Ready column
    const room102Card = within(dirtyCol).getByRole('button', { name: /Room 102/i })
    await user.click(within(room102Card).getByRole('button', { name: /Mark Cleaned/i }))
    await waitFor(() => {
      expect(within(readyCol).getByText('102')).toBeInTheDocument()
    })
  })

  it('opens room detail sheet and assigns a cleaner', async () => {
    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    const room102Card = await screen.findByRole('button', { name: /Room 102/i })
    await user.click(room102Card)

    const dialog = await screen.findByRole('dialog', { name: /Room 102 details/i })
    await user.click(within(dialog).getByRole('button', { name: 'Samir Patel' }))

    await waitFor(() => {
      expect(screen.getAllByText('Samir Patel').length).toBeGreaterThanOrEqual(1)
    })
  })

  it('handles both applied AI guest requests and needs_review staff queue resolution', async () => {
    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    await screen.findByText('101')
    // Open Guest Request sheet (desktop button)
    const guestBtns = screen.getAllByRole('button', { name: /Guest Request/i })
    await user.click(guestBtns[0])

    const dialog = await screen.findByRole('dialog', { name: /Guest request AI assistant/i })
    await user.type(
      within(dialog).getByLabelText(/Guest Message/i),
      'Can I have extra towels, and please skip cleaning today.',
    )
    await user.click(within(dialog).getByRole('button', { name: /Triage & Send to Board/i }))

    expect(await within(dialog).findByText(/Added to Room 101/i)).toBeInTheDocument()
    expect(within(dialog).getByText('Deliver extra towels')).toBeInTheDocument()
    expect(within(dialog).getByText('Skip cleaning today')).toBeInTheDocument()

    // Now test ambiguous request routing to Staff Review Queue
    await user.click(within(dialog).getByRole('button', { name: /Log Another/i }))
    await user.type(
      within(dialog).getByLabelText(/Guest Message/i),
      'Please bring extra sparkling water right away.',
    )
    await user.click(within(dialog).getByRole('button', { name: /Triage & Send to Board/i }))

    expect(await within(dialog).findByText(/Saved to Staff Review Queue/i)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: /Open Review Queue/i }))

    const reviewDialog = await screen.findByRole('dialog', { name: /Staff review queue/i })
    expect(await within(reviewDialog).findByText(/Needs Staff Review/i)).toBeInTheDocument()
    await user.click(within(reviewDialog).getByRole('button', { name: '103' }))
    await user.click(within(reviewDialog).getByRole('button', { name: /Approve & Add to Board/i }))

    await waitFor(() => {
      expect(within(reviewDialog).getByText(/Review queue is clear/i)).toBeInTheDocument()
    })

    // Close review queue and verify off-topic query displays Hotel & Room Requests Only notice
    await user.click(within(reviewDialog).getByRole('button', { name: /Close staff review queue/i }))
    await user.click(screen.getAllByRole('button', { name: /Guest Request/i })[0])
    const guestDialog2 = await screen.findByRole('dialog', { name: /Guest request AI assistant/i })
    await user.click(within(guestDialog2).getByRole('button', { name: /Off-topic test/i }))
    await user.click(within(guestDialog2).getByRole('button', { name: /Triage & Send to Board/i }))
    expect(await within(guestDialog2).findByText(/Hotel & Room Requests Only/i)).toBeInTheDocument()
  }, 15000)

  it('renders error state and recovers cleanly on retry', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: 'Database temporarily down' }), { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(buildBoard(makeRooms(), 0)), { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    expect(await screen.findByText(/Unable to load the housekeeping board/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Try Again/i }))
    expect(await screen.findByText('101')).toBeInTheDocument()
  })

  it('filters columns by status, completes cleaning task inside room detail sheet, and replays booking events', async () => {
    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    await screen.findByText('101')

    // Filter to Dirty only -> Occupied and Ready columns hidden
    await user.click(screen.getByRole('tab', { name: /Dirty/i }))
    expect(screen.getByRole('region', { name: 'Dirty rooms' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Occupied rooms' })).not.toBeInTheDocument()

    // Back to All Rooms
    await user.click(screen.getByRole('tab', { name: /All Rooms/i }))
    expect(screen.getByRole('region', { name: 'Occupied rooms' })).toBeInTheDocument()

    // Open Room 102 and complete its cleaning task -> Room 102 transitions to Ready
    await user.click(screen.getByRole('button', { name: /Room 102/i }))
    const detailDialog = await screen.findByRole('dialog', { name: /Room 102 details/i })
    await user.click(within(detailDialog).getByRole('button', { name: /Complete Full turnover clean/i }))
    await waitFor(() => {
      const readyCol = screen.getByRole('region', { name: 'Ready rooms' })
      expect(within(readyCol).getByText('102')).toBeInTheDocument()
    })
    await user.click(within(detailDialog).getByRole('button', { name: /Close room details/i }))

    // Replay sample 4 booking events via Booking Feed sheet
    await user.click(screen.getByRole('button', { name: /Booking Feed/i }))
    const feedDialog = await screen.findByRole('dialog', { name: /Booking event stream simulator/i })
    await user.click(within(feedDialog).getByRole('button', { name: /Apply Booking Events/i }))

    expect(await within(feedDialog).findByText(/Applied: 2/i)).toBeInTheDocument()
    expect(within(feedDialog).getByText(/Duplicates ignored: 1/i)).toBeInTheDocument()
    expect(within(feedDialog).getByText(/Stale ignored: 1/i)).toBeInTheDocument()
  })

  it('shows Arriving Today priority filter and lets staff toggle arrival priority', async () => {
    const user = userEvent.setup()
    render(<App introDurationMs={0} />)

    expect(await screen.findByText(/Arriving today/i)).toBeInTheDocument()

    // Filter to Arriving Today -> only Room 103 shows after exit transition
    await user.click(screen.getByRole('tab', { name: /Arriving Today/i }))
    expect(await screen.findByText('103')).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText('102')).not.toBeInTheDocument()
    })

    // Back to All Rooms, open Room 102, mark Arriving Today
    await user.click(screen.getByRole('tab', { name: /All Rooms/i }))
    await user.click(await screen.findByRole('button', { name: /Room 102/i }))
    const detailDialog = await screen.findByRole('dialog', { name: /Room 102 details/i })
    await user.click(within(detailDialog).getByRole('button', { name: /Mark Arriving Today/i }))

    await waitFor(() => {
      expect(within(detailDialog).getByRole('button', { name: /Arriving Today ✓/i })).toBeInTheDocument()
    })
  })

  it('plays the hotel door welcome intro with witty loading bar and auto-opens dashboard', async () => {
    render(<App introDurationMs={180} />)

    // Welcome screen & witty hotel copy appear immediately with no click needed
    expect(screen.getByRole('status', { name: /Opening Housekeeping Board/i })).toBeInTheDocument()
    expect(screen.getByText(/Fresh sheets,/i)).toBeInTheDocument()

    // Automatically transitions away to reveal All Rooms board under 5s
    await waitFor(
      () => {
        expect(
          screen.queryByRole('status', { name: /Opening Housekeeping Board/i }),
        ).not.toBeInTheDocument()
      },
      { timeout: 2000 },
    )
    expect(await screen.findByText('101')).toBeInTheDocument()
  })

  it('activates housekeeping fork cursor on desktop and responds to clicks and scrolling', async () => {
    const origMatchMedia = window.matchMedia
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('pointer: fine'),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }))

    try {
      render(<App introDurationMs={0} />)
      const cursorLayer = await screen.findByTestId('housekeeping-cursor')
      expect(cursorLayer).toBeInTheDocument()

      fireEvent.mouseMove(window, { clientX: 120, clientY: 160 })
      fireEvent.mouseDown(window, { button: 0, clientX: 120, clientY: 160 })
      expect(cursorLayer).toHaveAttribute('data-click-state', 'left')

      fireEvent.contextMenu(window, { clientX: 140, clientY: 180 })
      expect(cursorLayer).toHaveAttribute('data-click-state', 'right')

      fireEvent.wheel(window, { deltaY: 120 })
      expect(cursorLayer).toHaveAttribute('data-scroll-dir', 'down')

      fireEvent.wheel(window, { deltaY: -120 })
      expect(cursorLayer).toHaveAttribute('data-scroll-dir', 'up')
    } finally {
      window.matchMedia = origMatchMedia
    }
  })
})
