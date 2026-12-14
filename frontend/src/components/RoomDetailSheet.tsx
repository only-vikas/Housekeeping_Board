import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  CalendarClock,
  Check,
  Clock,
  Loader2,
  LogIn,
  LogOut,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react'
import type { Room, Task, TaskKind } from '../types'
import {
  SPRING_PILL,
  SPRING_SHEET,
  STATUS_META,
  TASK_KIND_META,
  formatArrivalTime,
  formatRelativeTime,
  useIsMobile,
} from '../utils'

interface RoomDetailSheetProps {
  room: Room | null
  cleaners: string[]
  isBusy: boolean
  onClose: () => void
  onCheckout: (room: Room) => Promise<void>
  onCheckin: (room: Room, guestName: string) => Promise<void>
  onMarkCleaned: (room: Room) => Promise<void>
  onAssignCleaner: (room: Room, cleaner: string | null) => Promise<void>
  onUpdatePriority: (
    room: Room,
    payload: {
      arriving_today: boolean
      next_arrival_at?: string | null
      next_guest_name?: string | null
    },
  ) => Promise<void>
  onToggleTask: (task: Task) => Promise<void>
  onAddTask: (room: Room, title: string, kind: TaskKind) => Promise<void>
  onDeleteTask: (taskId: number) => Promise<void>
}

export function RoomDetailSheet({
  room,
  cleaners,
  isBusy,
  onClose,
  onCheckout,
  onCheckin,
  onMarkCleaned,
  onAssignCleaner,
  onUpdatePriority,
  onToggleTask,
  onAddTask,
  onDeleteTask,
}: RoomDetailSheetProps) {
  const isMobile = useIsMobile()
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskKind, setNewTaskKind] = useState<TaskKind>('guest_request')
  const [guestNameInput, setGuestNameInput] = useState('')
  const [customCleaner, setCustomCleaner] = useState('')
  const [showCustomCleaner, setShowCustomCleaner] = useState(false)
  const [arrivalGuestInput, setArrivalGuestInput] = useState('')

  useEffect(() => {
    setArrivalGuestInput(room?.next_guest_name ?? '')
  }, [room?.id, room?.next_guest_name])

  const handleAddTask = async (e: FormEvent) => {
    e.preventDefault()
    if (!room || !newTaskTitle.trim()) return
    await onAddTask(room, newTaskTitle.trim(), newTaskKind)
    setNewTaskTitle('')
  }

  const handleAssignCustomCleaner = async (e: FormEvent) => {
    e.preventDefault()
    if (!room || !customCleaner.trim()) return
    await onAssignCleaner(room, customCleaner.trim())
    setCustomCleaner('')
    setShowCustomCleaner(false)
  }

  const meta = room ? STATUS_META[room.status] : null
  const openTasks = room ? room.tasks.filter((t) => t.status === 'open') : []
  const completedTasks = room ? room.tasks.filter((t) => t.status === 'completed') : []

  return (
    <AnimatePresence>
      {room && meta ? (
        <div className="fixed inset-0 z-40 flex items-end justify-end md:items-stretch">
          {/* Backdrop */}
          <motion.div
            key="room-sheet-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-obsidian/35 backdrop-blur-[2px]"
          />

          {/* Responsive Bottom Sheet (mobile) / Side Drawer (desktop) */}
          <motion.section
            key={`room-sheet-${room.id}`}
            role="dialog"
            aria-modal="true"
            aria-label={`Room ${room.room_number} details`}
            initial={isMobile ? { y: '100%' } : { x: '100%' }}
            animate={isMobile ? { y: 0 } : { x: 0 }}
            exit={isMobile ? { y: '100%' } : { x: '100%' }}
            transition={SPRING_SHEET}
            drag={isMobile ? 'y' : false}
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.25 }}
            onDragEnd={(_event, info) => {
              if (isMobile && info.offset.y > 110) {
                onClose()
              }
            }}
            className="relative z-50 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl border border-stoneborder bg-travertine shadow-2xl md:h-full md:max-h-none md:max-w-lg md:rounded-none md:rounded-l-3xl"
          >
            {/* Mobile Drag Handle */}
            <div className="flex justify-center pb-1 pt-3 md:hidden">
              <div className="h-1.5 w-12 rounded-full bg-stone-300" />
            </div>

            {/* Header */}
            <div className="flex items-start justify-between border-b border-stoneborder bg-linen px-5 pb-4 pt-3 md:px-6 md:pt-6">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="font-mono text-2xl font-semibold text-obsidian">
                    Room {room.room_number}
                  </h2>
                  <AnimatePresence mode="wait">
                    <motion.span
                      key={room.status}
                      initial={{ opacity: 0, scale: 0.9 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={SPRING_PILL}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${meta.badgeBg}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
                      {meta.label}
                    </motion.span>
                  </AnimatePresence>
                </div>
                <p className="mt-1 text-sm text-stone-600">
                  Floor {room.floor} · {room.room_type}
                  {room.status === 'occupied' && room.guest_name
                    ? ` · Guest: ${room.guest_name}`
                    : ''}
                </p>
                {room.last_cleaned_at ? (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-stone-500">
                    <Clock className="h-3.5 w-3.5" />
                    Last cleaned {formatRelativeTime(room.last_cleaned_at)}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close room details"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-stoneborder bg-travertine text-stone-600 transition hover:bg-stone-200/70 hover:text-obsidian"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5 md:px-6">
              {/* Primary Room Action Card */}
              <div className="rounded-2xl border border-stoneborder bg-linen p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Room Status Action
                </p>
                {room.status === 'occupied' ? (
                  <div className="mt-2.5 space-y-3">
                    <p className="text-sm text-stone-600">
                      Checking the guest out marks Room {room.room_number} as{' '}
                      <strong className="text-amber-800">Dirty</strong> and creates an
                      automatic turnover cleaning task.
                    </p>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      disabled={isBusy}
                      onClick={() => onCheckout(room)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-amber-700 disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <LogOut className="h-4 w-4" />
                      )}
                      Check Out Guest
                    </motion.button>
                  </div>
                ) : room.status === 'dirty' ? (
                  <div className="mt-2.5 space-y-3">
                    <p className="text-sm text-stone-600">
                      Complete the turnover cleaning task or tap below to mark Room{' '}
                      {room.room_number} as{' '}
                      <strong className="text-emerald-800">Ready</strong>.
                    </p>
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.98 }}
                      disabled={isBusy}
                      onClick={() => onMarkCleaned(room)}
                      className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-emeralddeep px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emeraldmid disabled:opacity-60"
                    >
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="h-4 w-4" />
                      )}
                      Mark Room Cleaned
                    </motion.button>
                  </div>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      await onCheckin(room, guestNameInput.trim())
                      setGuestNameInput('')
                    }}
                    className="mt-2.5 space-y-2.5"
                  >
                    <p className="text-sm text-stone-600">
                      Room {room.room_number} is inspected and ready for arrival.
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={guestNameInput}
                        onChange={(e) => setGuestNameInput(e.target.value)}
                        placeholder="Guest name (optional)"
                        className="min-h-[44px] flex-1 rounded-xl border border-stoneborder bg-travertine px-3 text-sm text-obsidian placeholder:text-stone-400 focus:border-emeralddeep focus:outline-none"
                      />
                      <motion.button
                        type="submit"
                        whileTap={{ scale: 0.97 }}
                        disabled={isBusy}
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-obsidian px-4 text-sm font-semibold text-white transition hover:bg-stone-800 disabled:opacity-60"
                      >
                        <LogIn className="h-4 w-4" />
                        Check In
                      </motion.button>
                    </div>
                  </form>
                )}
              </div>

              {/* Cleaner Assignment */}
              <div className="rounded-2xl border border-stoneborder bg-linen p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                    <UserCheck className="h-3.5 w-3.5" />
                    Assigned Cleaner
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCustomCleaner((v) => !v)}
                    className="text-xs font-semibold text-emeraldmid hover:underline"
                  >
                    {showCustomCleaner ? 'Cancel' : '+ Custom name'}
                  </button>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {[...cleaners, null].map((cleaner) => {
                    const isSelected = (room.assigned_cleaner ?? null) === cleaner
                    const label = cleaner ?? 'Unassigned'
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={isBusy}
                        onClick={() => onAssignCleaner(room, cleaner)}
                        className={`relative min-h-[38px] rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                          isSelected
                            ? 'border-emeralddeep text-white'
                            : 'border-stoneborder bg-travertine text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        {isSelected ? (
                          <motion.span
                            layoutId={`cleaner-pill-${room.id}`}
                            transition={SPRING_PILL}
                            className="absolute inset-0 rounded-xl bg-emeralddeep"
                          />
                        ) : null}
                        <span className="relative z-10">{label}</span>
                      </button>
                    )
                  })}
                </div>

                <AnimatePresence>
                  {showCustomCleaner ? (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleAssignCustomCleaner}
                      className="mt-3 flex gap-2 overflow-hidden"
                    >
                      <input
                        type="text"
                        value={customCleaner}
                        onChange={(e) => setCustomCleaner(e.target.value)}
                        placeholder="Staff member name"
                        className="min-h-[40px] flex-1 rounded-xl border border-stoneborder bg-travertine px-3 text-sm focus:border-emeralddeep focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!customCleaner.trim() || isBusy}
                        className="min-h-[40px] rounded-xl bg-emeralddeep px-3.5 text-xs font-semibold text-white disabled:opacity-50"
                      >
                        Assign
                      </button>
                    </motion.form>
                  ) : null}
                </AnimatePresence>
              </div>

              {/* Arrival Priority Toggle */}
              <div className="rounded-2xl border border-stoneborder bg-linen p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                      <CalendarClock className="h-3.5 w-3.5 text-emeraldmid" />
                      Arrival Priority
                    </p>
                    <p className="mt-1 text-xs text-stone-600">
                      {room.arriving_today
                        ? `Pinned near the top of the board${
                            room.next_arrival_at
                              ? ` · ETA ${formatArrivalTime(room.next_arrival_at)}`
                              : ''
                          }.`
                        : 'Mark if a new guest checks into this room today.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      onUpdatePriority(room, {
                        arriving_today: !room.arriving_today,
                        next_arrival_at: !room.arriving_today
                          ? new Date(Date.now() + 2 * 3600 * 1000).toISOString()
                          : null,
                        next_guest_name: !room.arriving_today
                          ? arrivalGuestInput.trim() || null
                          : null,
                      })
                    }
                    className={`min-h-[38px] shrink-0 rounded-xl border px-3 text-xs font-semibold transition ${
                      room.arriving_today
                        ? 'border-emeralddeep bg-emeralddeep text-white hover:bg-emeraldmid'
                        : 'border-stoneborder bg-travertine text-stone-700 hover:border-stone-400'
                    }`}
                  >
                    {room.arriving_today ? 'Arriving Today ✓' : 'Mark Arriving Today'}
                  </button>
                </div>

                {room.arriving_today ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault()
                      await onUpdatePriority(room, {
                        arriving_today: true,
                        next_arrival_at: room.next_arrival_at || new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                        next_guest_name: arrivalGuestInput.trim() || null,
                      })
                    }}
                    className="mt-3 flex gap-2"
                  >
                    <input
                      type="text"
                      value={arrivalGuestInput}
                      onChange={(e) => setArrivalGuestInput(e.target.value)}
                      placeholder="Incoming guest name (optional)"
                      className="min-h-[38px] flex-1 rounded-xl border border-stoneborder bg-travertine px-3 text-xs text-obsidian focus:border-emeralddeep focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={isBusy}
                      className="min-h-[38px] rounded-xl border border-stoneborder bg-travertine px-3 text-xs font-semibold text-obsidian hover:border-stone-400 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </form>
                ) : null}
              </div>

              {/* Tasks & Guest Notes */}
              <div className="rounded-2xl border border-stoneborder bg-linen p-4 shadow-sm">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                    Tasks & Guest Notes ({openTasks.length} open)
                  </p>
                </div>

                {/* Add task form */}
                <form onSubmit={handleAddTask} className="mt-3 space-y-2.5">
                  <div className="flex flex-wrap gap-1.5">
                    {(['guest_request', 'note', 'cleaning'] as TaskKind[]).map((kind) => (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => setNewTaskKind(kind)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                          newTaskKind === kind
                            ? 'border-obsidian bg-obsidian text-white'
                            : 'border-stoneborder bg-travertine text-stone-600 hover:text-obsidian'
                        }`}
                      >
                        {TASK_KIND_META[kind].label}
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      placeholder={
                        newTaskKind === 'note'
                          ? 'Add a housekeeping note...'
                          : newTaskKind === 'cleaning'
                            ? 'Add a cleaning task...'
                            : 'Add a guest request...'
                      }
                      className="min-h-[44px] flex-1 rounded-xl border border-stoneborder bg-travertine px-3 text-sm text-obsidian placeholder:text-stone-400 focus:border-emeralddeep focus:outline-none"
                    />
                    <motion.button
                      type="submit"
                      whileTap={{ scale: 0.96 }}
                      disabled={!newTaskTitle.trim() || isBusy}
                      className="inline-flex min-h-[44px] items-center gap-1 rounded-xl bg-obsidian px-3.5 text-xs font-semibold text-white transition hover:bg-stone-800 disabled:opacity-50"
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </motion.button>
                  </div>
                </form>

                {/* Open tasks */}
                <div className="mt-4 space-y-2">
                  <AnimatePresence mode="popLayout">
                    {openTasks.length === 0 && completedTasks.length === 0 ? (
                      <motion.p
                        key="empty-tasks"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        className="rounded-xl border border-dashed border-stone-200 bg-travertine/60 px-4 py-5 text-center text-sm text-stone-500"
                      >
                        No tasks or notes for Room {room.room_number}.
                      </motion.p>
                    ) : null}

                    {openTasks.map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        isBusy={isBusy}
                        onToggle={() => onToggleTask(task)}
                        onDelete={() => onDeleteTask(task.id)}
                      />
                    ))}
                  </AnimatePresence>
                </div>

                {/* Completed tasks */}
                {completedTasks.length > 0 ? (
                  <div className="mt-4 border-t border-stone-100 pt-3">
                    <p className="mb-2 text-xs font-medium text-stone-400">
                      Completed ({completedTasks.length})
                    </p>
                    <div className="space-y-1.5">
                      <AnimatePresence mode="popLayout">
                        {completedTasks.map((task) => (
                          <TaskRow
                            key={task.id}
                            task={task}
                            isBusy={isBusy}
                            onToggle={() => onToggleTask(task)}
                            onDelete={() => onDeleteTask(task.id)}
                          />
                        ))}
                      </AnimatePresence>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  )
}

function TaskRow({
  task,
  isBusy,
  onToggle,
  onDelete,
}: {
  task: Task
  isBusy: boolean
  onToggle: () => void
  onDelete: () => void
}) {
  const isCompleted = task.status === 'completed'
  const kindMeta = TASK_KIND_META[task.kind]

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -12 }}
      transition={{ duration: 0.2 }}
      className={`flex items-start gap-3 rounded-xl border p-3 transition ${
        isCompleted
          ? 'border-stone-200/70 bg-stone-50/70 opacity-75'
          : 'border-stoneborder bg-travertine/45'
      }`}
    >
      <button
        type="button"
        disabled={isBusy}
        onClick={onToggle}
        aria-label={
          isCompleted ? `Reopen ${task.title}` : `Complete ${task.title}`
        }
        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition ${
          isCompleted
            ? 'border-emerald-600 bg-emerald-600 text-white'
            : 'border-stone-400 bg-white hover:border-emeralddeep'
        }`}
      >
        <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none">
          <motion.path
            d="M3.5 8.5L6.5 11.5L12.5 4.5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={false}
            animate={{ pathLength: isCompleted ? 1 : 0, opacity: isCompleted ? 1 : 0 }}
            transition={{ duration: 0.22 }}
          />
        </svg>
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={`text-sm font-medium leading-snug ${
            isCompleted ? 'text-stone-500 line-through' : 'text-obsidian'
          }`}
        >
          {task.title}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${kindMeta.pillClass}`}
          >
            {task.source === 'ai' ? <Sparkles className="h-2.5 w-2.5" /> : null}
            {kindMeta.label}
          </span>
          {task.assigned_to ? (
            <span className="text-xs text-stone-500">· {task.assigned_to}</span>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        disabled={isBusy}
        onClick={onDelete}
        aria-label={`Delete task ${task.title}`}
        className="rounded-lg p-1.5 text-stone-400 transition hover:bg-rose-50 hover:text-rose-700"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </motion.div>
  )
}
