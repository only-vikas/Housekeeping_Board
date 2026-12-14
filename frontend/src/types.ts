export type RoomStatus = 'occupied' | 'dirty' | 'ready'
export type TaskKind = 'cleaning' | 'guest_request' | 'note'
export type TaskStatus = 'open' | 'completed'
export type TaskSource = 'system' | 'staff' | 'ai'
export type RequestStatus = 'applied' | 'needs_review' | 'resolved' | 'dismissed' | 'rejected'

export interface Task {
  id: number
  room_id: number
  title: string
  kind: TaskKind
  status: TaskStatus
  source: TaskSource
  assigned_to: string | null
  source_request_id: number | null
  created_at: string
  completed_at: string | null
}

export interface Room {
  id: number
  room_number: string
  floor: number
  room_type: string
  status: RoomStatus
  guest_name: string | null
  assigned_cleaner: string | null
  arriving_today: boolean
  next_arrival_at: string | null
  next_guest_name: string | null
  last_cleaned_at: string | null
  last_booking_event_at: string | null
  created_at: string
  updated_at: string
  tasks: Task[]
}

export interface BoardSummary {
  occupied: number
  dirty: number
  ready: number
  arriving_today: number
  needs_review: number
  total_rooms: number
}

export interface BoardResponse {
  rooms: Room[]
  summary: BoardSummary
  cleaners: string[]
}

export interface ProposedAction {
  title: string
  kind: TaskKind
}

export interface GuestRequestItem {
  id: number
  raw_text: string
  room_hint: string | null
  status: RequestStatus
  resolved_room_id: number | null
  resolved_room_number: string | null
  confidence: number | null
  llm_model: string | null
  review_reason: string | null
  proposed_actions: ProposedAction[]
  created_tasks: Task[]
  created_at: string
  resolved_at: string | null
}

export interface BookingEventResult {
  event_id: string
  type: 'checkin' | 'checkout'
  room: string
  occurred_at: string
  outcome: 'applied' | 'duplicate_ignored' | 'stale_ignored' | 'room_not_found'
  detail: string
}

export interface BookingEventBatchOut {
  processed: number
  applied: number
  duplicates_ignored: number
  stale_ignored: number
  errors: string[]
  results: BookingEventResult[]
}

export interface HealthOut {
  status: string
  database_connected: boolean
  database_backend: string
  ai_configured: boolean
  primary_model: string
  fallback_model: string
  room_count: number
}

export interface ToastItem {
  id: string
  title: string
  description?: string
  tone: 'success' | 'warning' | 'error' | 'info'
}
