import { motion } from 'framer-motion'
import {
  ArrowRight,
  CalendarClock,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  LogOut,
  Sparkles,
  UserCheck,
  UserX,
} from 'lucide-react'
import type { Room } from '../types'
import {
  SPRING_CARD,
  STATUS_META,
  TASK_KIND_META,
  formatArrivalTime,
  formatRelativeTime,
} from '../utils'

interface RoomCardProps {
  room: Room
  isBusy: boolean
  onSelect: (room: Room) => void
  onQuickCheckout: (room: Room) => void
  onQuickMarkCleaned: (room: Room) => void
  onQuickCheckin: (room: Room) => void
}

export function RoomCard({
  room,
  isBusy,
  onSelect,
  onQuickCheckout,
  onQuickMarkCleaned,
  onQuickCheckin,
}: RoomCardProps) {
  const meta = STATUS_META[room.status]
  const openTasks = room.tasks.filter((t) => t.status === 'open')
  const visibleTasks = openTasks.slice(0, 2)
  const extraCount = openTasks.length - visibleTasks.length
  const arrivalTimeLabel = formatArrivalTime(room.next_arrival_at)

  return (
    <motion.article
      layout="position"
      layoutId={`room-card-${room.id}`}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={SPRING_CARD}
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.99 }}
      onClick={() => onSelect(room)}
      role="button"
      tabIndex={0}
      aria-label={`Room ${room.room_number}, ${meta.label}${room.arriving_today ? ', Arriving today' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect(room)
        }
      }}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border bg-linen p-4 shadow-[0_1px_2px_rgba(22,26,23,0.04)] transition-shadow hover:border-stone-400/70 hover:shadow-[0_10px_24px_-12px_rgba(22,26,23,0.16)] focus:outline-none focus:ring-2 focus:ring-emeralddeep/40 ${
        room.arriving_today
          ? 'border-emeraldmid/45 ring-1 ring-emeraldmid/15'
          : 'border-stoneborder'
      }`}
    >
      {/* Subtle vertical status rail */}
      <div className={`absolute bottom-0 left-0 top-0 w-1 ${meta.railClass}`} />

      <div className="pl-2">
        {/* Top Row: Room number + status pill */}
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-baseline gap-2">
              <span className="font-mono text-xl font-semibold tracking-tight text-obsidian">
                {room.room_number}
              </span>
              <span className="text-xs font-medium text-stone-500">
                {room.floor}F · {room.room_type}
              </span>
            </div>
            <p className="mt-1 text-sm font-medium text-stone-700">
              {room.status === 'occupied'
                ? room.guest_name || 'Guest in residence'
                : room.status === 'dirty'
                  ? 'Awaiting turnover clean'
                  : `Ready · ${formatRelativeTime(room.last_cleaned_at)}`}
            </p>
          </div>

          <span
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${meta.badgeBg}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${meta.dotClass}`} />
            {meta.label}
          </span>
        </div>

        {/* Cleaner assignment + Arrival priority row */}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {room.arriving_today ? (
            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emeralddeep">
              <CalendarClock className="h-3.5 w-3.5 text-emeraldmid" />
              Arriving today
              {arrivalTimeLabel ? ` · ${arrivalTimeLabel}` : ''}
            </span>
          ) : null}

          <span
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium ${
              room.assigned_cleaner
                ? 'border-stone-200 bg-travertine/80 text-stone-800'
                : 'border-dashed border-stone-300 bg-stone-50 text-stone-500'
            }`}
          >
            {room.assigned_cleaner ? (
              <UserCheck className="h-3.5 w-3.5 text-emeraldmid" />
            ) : (
              <UserX className="h-3.5 w-3.5 text-stone-400" />
            )}
            {room.assigned_cleaner ? room.assigned_cleaner : 'Unassigned'}
          </span>

          {room.status === 'ready' && room.last_cleaned_at ? (
            <span className="inline-flex items-center gap-1 text-xs text-stone-500">
              <Clock className="h-3 w-3" />
              Cleaned {formatRelativeTime(room.last_cleaned_at)}
            </span>
          ) : null}
        </div>

        {room.arriving_today && room.next_guest_name ? (
          <p className="mt-1.5 text-xs text-stone-600">
            Incoming guest: <span className="font-medium text-obsidian">{room.next_guest_name}</span>
          </p>
        ) : null}

        {/* Active Tasks & Guest Notes */}
        {visibleTasks.length > 0 ? (
          <div className="mt-3 space-y-1.5">
            {visibleTasks.map((task) => {
              const kindMeta = TASK_KIND_META[task.kind]
              return (
                <div
                  key={task.id}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${kindMeta.pillClass}`}
                >
                  <span className="flex min-w-0 items-center gap-1.5 truncate font-medium">
                    {task.source === 'ai' ? (
                      <Sparkles className="h-3 w-3 shrink-0 opacity-75" />
                    ) : null}
                    <span className="truncate">{task.title}</span>
                  </span>
                  <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wider opacity-75">
                    {kindMeta.label}
                  </span>
                </div>
              )
            })}
            {extraCount > 0 ? (
              <p className="pl-1 text-xs font-medium text-stone-500">
                +{extraCount} more task{extraCount > 1 ? 's' : ''}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Primary 1-Tap Action + Details Trigger (44px+ mobile touch target) */}
        <div className="mt-4 flex items-center justify-between gap-2 border-t border-stone-100 pt-3">
          {room.status === 'occupied' ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation()
                onQuickCheckout(room)
              }}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-300 bg-travertine px-3 text-xs font-semibold text-obsidian transition hover:border-amber-400 hover:bg-amber-50 disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <LogOut className="h-3.5 w-3.5 text-amber-700" />
              )}
              Check Out
            </motion.button>
          ) : room.status === 'dirty' ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation()
                onQuickMarkCleaned(room)
              }}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emeralddeep px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-emeraldmid disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
              Mark Cleaned
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={isBusy}
              onClick={(e) => {
                e.stopPropagation()
                onQuickCheckin(room)
              }}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-3 text-xs font-semibold text-stone-700 transition hover:border-stone-300 hover:bg-stone-100 disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              Check In
            </motion.button>
          )}

          <span className="inline-flex min-h-[42px] items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-stone-500 transition group-hover:text-obsidian">
            Details
            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
          </span>
        </div>
      </div>
    </motion.article>
  )
}
