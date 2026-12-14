import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, MotionConfig, motion } from 'framer-motion'
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Inbox,
  RefreshCw,
  Rss,
  Sparkles,
} from 'lucide-react'
import {
  addRoomTask,
  assignCleaner,
  checkinRoom,
  checkoutRoom,
  deleteTask,
  fetchBoard,
  fetchGuestRequests,
  ingestBookingEventsJsonl,
  markRoomCleaned,
  resolveGuestRequest,
  submitGuestRequest,
  updateRoomPriority,
  updateTask,
} from './api'
import { BoardSkeleton } from './components/BoardSkeleton'
import { BookingEventsSheet } from './components/BookingEventsSheet'
import { GuestRequestSheet } from './components/GuestRequestSheet'
import { HousekeepingCursor } from './components/HousekeepingCursor'
import { ReviewQueueSheet } from './components/ReviewQueueSheet'
import { RoomCard } from './components/RoomCard'
import { RoomDetailSheet } from './components/RoomDetailSheet'
import { ToastStack } from './components/ToastStack'
import { WelcomeDoorIntro } from './components/WelcomeDoorIntro'
import type {
  BoardResponse,
  GuestRequestItem,
  ProposedAction,
  Room,
  RoomStatus,
  Task,
  TaskKind,
  ToastItem,
} from './types'
import { SPRING_PILL, STATUS_META, sortRoomsByPriority } from './utils'

type FilterOption = 'all' | 'arriving_today' | RoomStatus

const COLUMNS: { status: RoomStatus; nextHint?: string }[] = [
  { status: 'occupied', nextHint: 'Guest checks out →' },
  { status: 'dirty', nextHint: 'Task completed →' },
  { status: 'ready' },
]

interface AppProps {
  introDurationMs?: number
}

export default function App({ introDurationMs = 3500 }: AppProps) {
  const [board, setBoard] = useState<BoardResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)

  const [filter, setFilter] = useState<FilterOption>('all')
  const [selectedRoomId, setSelectedRoomId] = useState<number | null>(null)
  const [busyRoomIds, setBusyRoomIds] = useState<Record<number, boolean>>({})

  const [guestSheetOpen, setGuestSheetOpen] = useState(false)
  const [reviewSheetOpen, setReviewSheetOpen] = useState(false)
  const [bookingSheetOpen, setBookingSheetOpen] = useState(false)

  const [requests, setRequests] = useState<GuestRequestItem[]>([])
  const [requestsLoading, setRequestsLoading] = useState(false)
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const toastTimersRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    const timers = toastTimersRef.current
    return () => {
      timers.forEach((timerId) => window.clearTimeout(timerId))
      timers.clear()
    }
  }, [])

  const pushToast = useCallback(
    (title: string, tone: ToastItem['tone'] = 'info', description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setToasts((prev) => [...prev.slice(-3), { id, title, tone, description }])
      const timerId = window.setTimeout(() => {
        toastTimersRef.current.delete(id)
        setToasts((prev) => prev.filter((t) => t.id !== id))
      }, 4200)
      toastTimersRef.current.set(id, timerId)
    },
    [],
  )

  const dismissToast = useCallback((id: string) => {
    const timerId = toastTimersRef.current.get(id)
    if (timerId !== undefined) {
      window.clearTimeout(timerId)
      toastTimersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const loadBoard = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }
    setLoadError(null)
    try {
      const data = await fetchBoard()
      setBoard(data)
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load the housekeeping board.',
      )
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  const loadRequests = useCallback(async () => {
    setRequestsLoading(true)
    try {
      const items = await fetchGuestRequests()
      setRequests(items)
    } catch (err) {
      pushToast(
        'Could not load review queue',
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRequestsLoading(false)
    }
  }, [pushToast])

  useEffect(() => {
    void loadBoard()
  }, [loadBoard])

  useEffect(() => {
    if (reviewSheetOpen) {
      void loadRequests()
    }
  }, [reviewSheetOpen, loadRequests])

  const setRoomBusy = (roomId: number, busy: boolean) => {
    setBusyRoomIds((prev) => ({ ...prev, [roomId]: busy }))
  }

  const applyUpdatedRoom = useCallback((updated: Room) => {
    setBoard((prev) => {
      if (!prev) return prev
      const nextRooms = sortRoomsByPriority(
        prev.rooms.map((r) => (r.id === updated.id ? updated : r)),
      )
      const cleaners = [...prev.cleaners]
      if (updated.assigned_cleaner && !cleaners.includes(updated.assigned_cleaner)) {
        cleaners.push(updated.assigned_cleaner)
      }
      return {
        rooms: nextRooms,
        cleaners,
        summary: {
          ...prev.summary,
          occupied: nextRooms.filter((r) => r.status === 'occupied').length,
          dirty: nextRooms.filter((r) => r.status === 'dirty').length,
          ready: nextRooms.filter((r) => r.status === 'ready').length,
          arriving_today: nextRooms.filter((r) => r.arriving_today).length,
          total_rooms: nextRooms.length,
        },
      }
    })
  }, [])

  const handleCheckout = async (room: Room) => {
    setRoomBusy(room.id, true)
    try {
      const updated = await checkoutRoom(room.id)
      applyUpdatedRoom(updated)
      pushToast(
        `Room ${room.room_number} checked out`,
        'warning',
        'Moved to Dirty and created turnover cleaning task.',
      )
    } catch (err) {
      pushToast(
        `Could not check out Room ${room.room_number}`,
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleCheckin = async (room: Room, guestName = '') => {
    setRoomBusy(room.id, true)
    try {
      const updated = await checkinRoom(room.id, guestName)
      applyUpdatedRoom(updated)
      pushToast(
        `Room ${room.room_number} occupied`,
        'info',
        updated.guest_name ? `Guest: ${updated.guest_name}` : undefined,
      )
    } catch (err) {
      pushToast(
        `Could not check in Room ${room.room_number}`,
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleMarkCleaned = async (room: Room) => {
    setRoomBusy(room.id, true)
    try {
      const updated = await markRoomCleaned(room.id)
      applyUpdatedRoom(updated)
      pushToast(
        `Room ${room.room_number} is Ready`,
        'success',
        'Cleaning task completed and room verified.',
      )
    } catch (err) {
      pushToast(
        `Could not mark Room ${room.room_number} cleaned`,
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleAssignCleaner = async (room: Room, cleaner: string | null) => {
    setRoomBusy(room.id, true)
    try {
      const updated = await assignCleaner(room.id, cleaner)
      applyUpdatedRoom(updated)
      pushToast(
        cleaner
          ? `Assigned ${cleaner} to Room ${room.room_number}`
          : `Cleared cleaner on Room ${room.room_number}`,
        'info',
      )
    } catch (err) {
      pushToast(
        `Could not update cleaner`,
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleUpdatePriority = async (
    room: Room,
    payload: {
      arriving_today: boolean
      next_arrival_at?: string | null
      next_guest_name?: string | null
    },
  ) => {
    setRoomBusy(room.id, true)
    try {
      const updated = await updateRoomPriority(room.id, payload)
      applyUpdatedRoom(updated)
      pushToast(
        updated.arriving_today
          ? `Room ${room.room_number} prioritized`
          : `Cleared arrival priority on Room ${room.room_number}`,
        updated.arriving_today ? 'success' : 'info',
        updated.arriving_today ? 'Shown at the top of its column.' : undefined,
      )
    } catch (err) {
      pushToast(
        'Could not update arrival priority',
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleToggleTask = async (task: Task) => {
    setRoomBusy(task.room_id, true)
    try {
      const previousStatus = board?.rooms.find((r) => r.id === task.room_id)?.status
      const nextStatus = task.status === 'completed' ? 'open' : 'completed'
      const res = await updateTask(task.id, { status: nextStatus })
      applyUpdatedRoom(res.room)

      if (previousStatus === 'dirty' && res.room.status === 'ready') {
        pushToast(
          `Room ${res.room.room_number} is now Ready`,
          'success',
          'All cleaning tasks completed.',
        )
      }
    } catch (err) {
      pushToast(
        'Could not update task',
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(task.room_id, false)
    }
  }

  const handleAddTask = async (room: Room, title: string, kind: TaskKind) => {
    setRoomBusy(room.id, true)
    try {
      await addRoomTask(room.id, { title, kind })
      await loadBoard(true)
      pushToast(`Added ${kind === 'note' ? 'note' : 'task'} to Room ${room.room_number}`, 'success')
    } catch (err) {
      pushToast(
        'Could not add task',
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      setRoomBusy(room.id, false)
    }
  }

  const handleDeleteTask = async (taskId: number) => {
    const ownerRoom = board?.rooms.find((r) => r.tasks.some((t) => t.id === taskId))
    if (ownerRoom) setRoomBusy(ownerRoom.id, true)
    try {
      const updated = await deleteTask(taskId)
      applyUpdatedRoom(updated)
    } catch (err) {
      pushToast(
        'Could not delete task',
        'error',
        err instanceof Error ? err.message : undefined,
      )
    } finally {
      if (ownerRoom) setRoomBusy(ownerRoom.id, false)
    }
  }

  const handleSubmitGuestRequest = async (message: string, roomNumber: string | null) => {
    const created = await submitGuestRequest(message, roomNumber)
    await loadBoard(true)
    if (created.status === 'applied') {
      pushToast(
        `Added to Room ${created.resolved_room_number}`,
        'success',
        `${created.created_tasks.length} item(s) created by AI triage.`,
      )
    } else if (created.status === 'rejected') {
      pushToast(
        'Hotel & room requests only',
        'info',
        'Off-topic query ignored. Please ask about your room or stay.',
      )
    } else {
      pushToast(
        'Saved to Staff Review Queue',
        'warning',
        'Request needed human verification — nothing was lost.',
      )
    }
    return created
  }

  const handleResolveRequest = async (
    requestId: number,
    payload: {
      action: 'approve' | 'dismiss'
      room_id?: number | null
      items?: ProposedAction[]
      note?: string | null
    },
  ) => {
    const resolved = await resolveGuestRequest(requestId, payload)
    await Promise.all([loadBoard(true), loadRequests()])
    if (resolved.status === 'resolved') {
      pushToast(
        `Applied to Room ${resolved.resolved_room_number}`,
        'success',
        `${resolved.created_tasks.length} item(s) added to board.`,
      )
    } else {
      pushToast('Request dismissed from review queue', 'info')
    }
  }

  const handleIngestBookingEvents = async (jsonl: string) => {
    const res = await ingestBookingEventsJsonl(jsonl)
    await loadBoard(true)
    pushToast(
      `Processed ${res.processed} booking event(s)`,
      'success',
      `Applied ${res.applied} · Duplicates ${res.duplicates_ignored} · Stale ${res.stale_ignored}`,
    )
    return res
  }

  const rooms = board?.rooms ?? []
  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  )

  const visibleColumns = useMemo(
    () =>
      filter === 'all' || filter === 'arriving_today'
        ? COLUMNS
        : COLUMNS.filter((col) => col.status === filter),
    [filter],
  )

  const needsReviewCount = board?.summary.needs_review ?? 0

  return (
    <MotionConfig reducedMotion="user">
      <HousekeepingCursor />
      <WelcomeDoorIntro durationMs={introDurationMs} />
      <div className="paper-grain min-h-screen pb-24 md:pb-12">
        {/* Top Command Header */}
        <header className="sticky top-0 z-30 border-b border-stoneborder bg-linen/90 backdrop-blur-md">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emeralddeep text-white shadow-sm">
                <span className="font-serif text-lg font-semibold italic">H</span>
              </div>
              <div className="min-w-0">
                <h1 className="truncate font-serif text-xl font-medium tracking-tight text-obsidian sm:text-2xl">
                  Housekeeping <span className="italic text-emeraldmid">Board</span>
                </h1>
                <p className="truncate text-xs text-stone-500">
                  {board
                    ? `${board.summary.total_rooms} rooms · ${board.summary.dirty} dirty · ${board.summary.ready} ready`
                    : 'Connecting to property ledger...'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setBookingSheetOpen(true)}
                className="hidden min-h-[40px] items-center gap-1.5 rounded-xl border border-stoneborder bg-travertine px-3 text-xs font-semibold text-stone-700 transition hover:border-stone-400 hover:text-obsidian sm:inline-flex"
              >
                <Rss className="h-3.5 w-3.5" />
                Booking Feed
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setReviewSheetOpen(true)}
                className={`relative inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition ${
                  needsReviewCount > 0
                    ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100'
                    : 'border-stoneborder bg-travertine text-stone-700 hover:border-stone-400'
                }`}
              >
                <Inbox className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Review Queue</span>
                <span
                  className={`inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-bold ${
                    needsReviewCount > 0
                      ? 'bg-rose-700 text-white'
                      : 'bg-stone-200 text-stone-700'
                  }`}
                >
                  {needsReviewCount}
                </span>
              </motion.button>

              <motion.button
                type="button"
                whileTap={{ scale: 0.96 }}
                onClick={() => setGuestSheetOpen(true)}
                className="hidden min-h-[40px] items-center gap-1.5 rounded-xl bg-emeralddeep px-3.5 text-xs font-semibold text-white shadow-sm transition hover:bg-emeraldmid sm:inline-flex"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Guest Request
              </motion.button>

              <button
                type="button"
                onClick={() => loadBoard(true)}
                disabled={refreshing}
                aria-label="Refresh board"
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-stoneborder bg-travertine text-stone-600 transition hover:text-obsidian disabled:opacity-50"
              >
                <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Interactive Status Filter Bar */}
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 overflow-x-auto border-t border-stone-200/70 px-4 py-2.5 sm:px-6">
            <div className="flex items-center gap-1.5" role="tablist" aria-label="Filter rooms by status">
              {(
                [
                  { key: 'all', label: 'All Rooms', count: board?.summary.total_rooms ?? 0 },
                  { key: 'arriving_today', label: 'Arriving Today', count: board?.summary.arriving_today ?? 0 },
                  { key: 'occupied', label: 'Occupied', count: board?.summary.occupied ?? 0 },
                  { key: 'dirty', label: 'Dirty', count: board?.summary.dirty ?? 0 },
                  { key: 'ready', label: 'Ready', count: board?.summary.ready ?? 0 },
                ] as { key: FilterOption; label: string; count: number }[]
              ).map((tab) => {
                const active = filter === tab.key
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.key)}
                    className={`relative inline-flex min-h-[36px] shrink-0 items-center gap-2 rounded-full px-3.5 text-xs font-semibold transition ${
                      active ? 'text-white' : 'text-stone-600 hover:text-obsidian'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="status-filter-pill"
                        transition={SPRING_PILL}
                        className="absolute inset-0 rounded-full bg-obsidian shadow-sm"
                      />
                    ) : null}
                    <span className="relative z-10">{tab.label}</span>
                    <span
                      className={`relative z-10 rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                        active ? 'bg-white/20 text-white' : 'bg-stone-200/80 text-stone-700'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => setBookingSheetOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-stone-500 hover:text-obsidian sm:hidden"
            >
              <Rss className="h-3.5 w-3.5" />
              Feed
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto max-w-7xl px-4 pt-5 sm:px-6 sm:pt-7">
          {loadError ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center shadow-sm"
            >
              <AlertCircle className="mx-auto h-7 w-7 text-rose-700" />
              <h2 className="mt-2 font-serif text-xl font-medium text-rose-950">
                Unable to load the housekeeping board
              </h2>
              <p className="mt-1 text-sm text-rose-900/80">{loadError}</p>
              <button
                type="button"
                onClick={() => loadBoard()}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-rose-800 px-4 text-xs font-semibold text-white hover:bg-rose-900"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try Again
              </button>
            </motion.div>
          ) : loading && !board ? (
            <BoardSkeleton />
          ) : (
            <LayoutGroup>
              <div
                className={`grid grid-cols-1 gap-5 ${
                  visibleColumns.length === 3
                    ? 'md:grid-cols-3'
                    : 'mx-auto max-w-2xl'
                }`}
              >
                {visibleColumns.map((col) => {
                  const meta = STATUS_META[col.status]
                  const colRooms = rooms.filter(
                    (r) =>
                      r.status === col.status &&
                      (filter !== 'arriving_today' || r.arriving_today),
                  )

                  return (
                    <section
                      key={col.status}
                      aria-label={`${meta.label} rooms`}
                      className={`flex flex-col rounded-3xl border p-4 ${meta.columnSurface}`}
                    >
                      {/* Column Header */}
                      <div className="mb-3.5 flex items-center justify-between gap-2 px-1">
                        <div className="flex items-center gap-2.5">
                          <span className={`h-2.5 w-2.5 rounded-full ${meta.dotClass}`} />
                          <div>
                            <h2 className="font-serif text-xl font-medium leading-none text-obsidian">
                              {meta.label}
                            </h2>
                            <p className="mt-1 text-[11px] font-medium text-stone-500">
                              {meta.shortHint}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          {col.nextHint && filter === 'all' ? (
                            <span className="hidden items-center gap-1 text-[11px] font-medium text-stone-400 lg:inline-flex">
                              {col.nextHint.replace(' →', '')}
                              <ArrowRight className="h-3 w-3" />
                            </span>
                          ) : null}
                          <span className="rounded-full border border-stoneborder bg-linen px-2.5 py-0.5 font-mono text-xs font-semibold text-obsidian">
                            {colRooms.length}
                          </span>
                        </div>
                      </div>

                      {/* Room Cards */}
                      <div className="flex flex-1 flex-col gap-3">
                        <AnimatePresence mode="popLayout">
                          {colRooms.length === 0 ? (
                            <motion.div
                              key={`empty-${col.status}`}
                              layout
                              initial={{ opacity: 0 }}
                              animate={{ opacity: 1 }}
                              exit={{ opacity: 0 }}
                              className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-stone-300/90 bg-linen/50 px-4 py-10 text-center"
                            >
                              <CheckCircle2 className="h-6 w-6 text-stone-400" />
                              <p className="mt-2 text-sm font-medium text-stone-600">
                                No {meta.label.toLowerCase()} rooms
                              </p>
                              <p className="mt-0.5 text-xs text-stone-400">
                                {col.status === 'dirty'
                                  ? 'All turnovers are caught up.'
                                  : col.status === 'ready'
                                    ? 'Completed cleanings will appear here.'
                                    : 'Checked-in rooms will appear here.'}
                              </p>
                            </motion.div>
                          ) : (
                            colRooms.map((room) => (
                              <RoomCard
                                key={room.id}
                                room={room}
                                isBusy={Boolean(busyRoomIds[room.id])}
                                onSelect={(r) => setSelectedRoomId(r.id)}
                                onQuickCheckout={handleCheckout}
                                onQuickMarkCleaned={handleMarkCleaned}
                                onQuickCheckin={(r) => handleCheckin(r)}
                              />
                            ))
                          )}
                        </AnimatePresence>
                      </div>
                    </section>
                  )
                })}
              </div>
            </LayoutGroup>
          )}
        </main>

        {/* Mobile Bottom Thumb Dock */}
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-stoneborder bg-linen/95 px-4 py-3 backdrop-blur-md sm:hidden">
          <div className="flex items-center gap-2.5">
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setGuestSheetOpen(true)}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-emeralddeep px-4 text-sm font-semibold text-white shadow-sm"
            >
              <Sparkles className="h-4 w-4" />
              Guest Request
            </motion.button>
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setReviewSheetOpen(true)}
              className={`flex min-h-[46px] items-center justify-center gap-2 rounded-xl border px-4 text-sm font-semibold ${
                needsReviewCount > 0
                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                  : 'border-stoneborder bg-travertine text-obsidian'
              }`}
            >
              <Inbox className="h-4 w-4" />
              Review ({needsReviewCount})
            </motion.button>
          </div>
        </div>

        {/* Interactive Drawers & Modals */}
        <RoomDetailSheet
          room={selectedRoom}
          cleaners={board?.cleaners ?? []}
          isBusy={selectedRoom ? Boolean(busyRoomIds[selectedRoom.id]) : false}
          onClose={() => setSelectedRoomId(null)}
          onCheckout={handleCheckout}
          onCheckin={handleCheckin}
          onMarkCleaned={handleMarkCleaned}
          onAssignCleaner={handleAssignCleaner}
          onUpdatePriority={handleUpdatePriority}
          onToggleTask={handleToggleTask}
          onAddTask={handleAddTask}
          onDeleteTask={handleDeleteTask}
        />

        <GuestRequestSheet
          open={guestSheetOpen}
          rooms={rooms}
          onClose={() => setGuestSheetOpen(false)}
          onSubmit={handleSubmitGuestRequest}
          onOpenReviewQueue={() => setReviewSheetOpen(true)}
          onOpenRoom={(roomId) => setSelectedRoomId(roomId)}
        />

        <ReviewQueueSheet
          open={reviewSheetOpen}
          requests={requests}
          rooms={rooms}
          loading={requestsLoading}
          onClose={() => setReviewSheetOpen(false)}
          onResolve={handleResolveRequest}
        />

        <BookingEventsSheet
          open={bookingSheetOpen}
          onClose={() => setBookingSheetOpen(false)}
          onIngest={handleIngestBookingEvents}
        />

        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </div>
    </MotionConfig>
  )
}
