import type {
  BoardResponse,
  BookingEventBatchOut,
  BookingEventResult,
  GuestRequestItem,
  HealthOut,
  ProposedAction,
  Room,
  Task,
  TaskKind,
  TaskStatus,
} from './types'

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = await response.json()
    if (typeof data?.detail === 'string') {
      return data.detail
    }
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: { msg?: string; loc?: unknown[] }) => {
          const field = Array.isArray(item.loc) ? item.loc[item.loc.length - 1] : null
          return field ? `${String(field)}: ${item.msg ?? 'invalid value'}` : (item.msg ?? 'Validation error')
        })
        .join('; ')
    }
    return response.statusText || `Request failed (${response.status})`
  } catch {
    return response.statusText || `Request failed (${response.status})`
  }
}

async function requestJson<T>(url: string, options?: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(url, {
      headers: {
        'Content-Type': 'application/json',
        ...(options?.headers ?? {}),
      },
      ...options,
    })
  } catch {
    throw new ApiError(0, 'Unable to reach the housekeeping server. Check your connection and retry.')
  }

  if (!response.ok) {
    const detail = await parseErrorDetail(response)
    throw new ApiError(response.status, detail)
  }

  return (await response.json()) as T
}

export function fetchBoard(): Promise<BoardResponse> {
  return requestJson<BoardResponse>('/api/rooms')
}

export function fetchHealth(): Promise<HealthOut> {
  return requestJson<HealthOut>('/api/health')
}

export function checkoutRoom(roomId: number): Promise<Room> {
  return requestJson<Room>(`/api/rooms/${roomId}/checkout`, { method: 'POST' })
}

export function checkinRoom(roomId: number, guestName?: string): Promise<Room> {
  return requestJson<Room>(`/api/rooms/${roomId}/checkin`, {
    method: 'POST',
    body: JSON.stringify({ guest_name: guestName || null }),
  })
}

export function markRoomCleaned(roomId: number): Promise<Room> {
  return requestJson<Room>(`/api/rooms/${roomId}/mark-cleaned`, { method: 'POST' })
}

export function assignCleaner(roomId: number, cleaner: string | null): Promise<Room> {
  return requestJson<Room>(`/api/rooms/${roomId}/cleaner`, {
    method: 'PATCH',
    body: JSON.stringify({ cleaner }),
  })
}

export function updateRoomPriority(
  roomId: number,
  payload: {
    arriving_today: boolean
    next_arrival_at?: string | null
    next_guest_name?: string | null
  },
): Promise<Room> {
  return requestJson<Room>(`/api/rooms/${roomId}/priority`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function addRoomTask(
  roomId: number,
  payload: { title: string; kind: TaskKind; assigned_to?: string | null },
): Promise<Task> {
  return requestJson<Task>(`/api/rooms/${roomId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function updateTask(
  taskId: number,
  payload: { status?: TaskStatus; assigned_to?: string | null; title?: string },
): Promise<{ task: Task; room: Room }> {
  return requestJson<{ task: Task; room: Room }>(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
}

export function deleteTask(taskId: number): Promise<Room> {
  return requestJson<Room>(`/api/tasks/${taskId}`, { method: 'DELETE' })
}

export function submitGuestRequest(
  message: string,
  roomNumber?: string | null,
): Promise<GuestRequestItem> {
  return requestJson<GuestRequestItem>('/api/guest-requests', {
    method: 'POST',
    body: JSON.stringify({
      message,
      room_number: roomNumber || null,
    }),
  })
}

export function fetchGuestRequests(status?: string): Promise<GuestRequestItem[]> {
  const qs = status ? `?status=${encodeURIComponent(status)}` : ''
  return requestJson<GuestRequestItem[]>(`/api/guest-requests${qs}`)
}

export function resolveGuestRequest(
  requestId: number,
  payload: {
    action: 'approve' | 'dismiss'
    room_id?: number | null
    room_number?: string | null
    items?: ProposedAction[]
    note?: string | null
  },
): Promise<GuestRequestItem> {
  return requestJson<GuestRequestItem>(`/api/guest-requests/${requestId}/resolve`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function ingestBookingEventsJsonl(jsonl: string): Promise<BookingEventBatchOut> {
  return requestJson<BookingEventBatchOut>('/api/booking-events', {
    method: 'POST',
    body: JSON.stringify({ jsonl }),
  })
}

export function fetchBookingEvents(): Promise<BookingEventResult[]> {
  return requestJson<BookingEventResult[]>('/api/booking-events')
}
