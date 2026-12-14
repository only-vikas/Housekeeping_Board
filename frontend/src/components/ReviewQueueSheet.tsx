import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import type { GuestRequestItem, ProposedAction, Room, TaskKind } from '../types'
import { SPRING_PILL, SPRING_SHEET, TASK_KIND_META, formatRelativeTime, useIsMobile } from '../utils'

interface ReviewQueueSheetProps {
  open: boolean
  requests: GuestRequestItem[]
  rooms: Room[]
  loading: boolean
  onClose: () => void
  onResolve: (
    requestId: number,
    payload: {
      action: 'approve' | 'dismiss'
      room_id?: number | null
      items?: ProposedAction[]
      note?: string | null
    },
  ) => Promise<void>
}

export function ReviewQueueSheet({
  open,
  requests,
  rooms,
  loading,
  onClose,
  onResolve,
}: ReviewQueueSheetProps) {
  const isMobile = useIsMobile()
  const [tab, setTab] = useState<'pending' | 'history'>('pending')
  const [busyId, setBusyId] = useState<number | null>(null)

  const pending = requests.filter((r) => r.status === 'needs_review')
  const history = requests.filter((r) => r.status !== 'needs_review')
  const visible = tab === 'pending' ? pending : history

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-40 flex items-end justify-end md:items-stretch">
          <motion.div
            key="review-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-obsidian/40 backdrop-blur-[2px]"
          />

          <motion.section
            key="review-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Staff review queue"
            initial={isMobile ? { y: '100%' } : { x: '100%' }}
            animate={isMobile ? { y: 0 } : { x: 0 }}
            exit={isMobile ? { y: '100%' } : { x: '100%' }}
            transition={SPRING_SHEET}
            className="relative z-50 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-stoneborder bg-travertine shadow-2xl md:h-full md:max-h-none md:max-w-xl md:rounded-none md:rounded-l-3xl"
          >
            <div className="flex items-start justify-between border-b border-stoneborder bg-linen px-5 py-4 md:px-6 md:py-5">
              <div>
                <h2 className="font-serif text-2xl font-medium text-obsidian">
                  Staff Review Queue
                </h2>
                <p className="text-xs text-stone-600">
                  Unclear requests or AI outages land here safely — nothing is lost or guessed.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close staff review queue"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-stoneborder bg-travertine text-stone-600 transition hover:text-obsidian"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tabs */}
            <div className="flex gap-2 border-b border-stoneborder bg-linen px-5 py-2.5 md:px-6">
              {[
                { key: 'pending' as const, label: `Needs Review (${pending.length})` },
                { key: 'history' as const, label: `Processed (${history.length})` },
              ].map((item) => {
                const active = tab === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTab(item.key)}
                    className={`relative rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active ? 'text-white' : 'text-stone-600 hover:text-obsidian'
                    }`}
                  >
                    {active ? (
                      <motion.span
                        layoutId="review-tab-pill"
                        transition={SPRING_PILL}
                        className="absolute inset-0 rounded-xl bg-obsidian"
                      />
                    ) : null}
                    <span className="relative z-10">{item.label}</span>
                  </button>
                )
              })}
            </div>

            {/* Content */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 md:px-6">
              {loading ? (
                <div className="flex items-center justify-center py-12 text-stone-500">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Loading requests...
                </div>
              ) : visible.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 bg-linen/70 p-8 text-center">
                  <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-700" />
                  <p className="mt-2 text-sm font-semibold text-obsidian">
                    {tab === 'pending' ? 'Review queue is clear' : 'No processed requests yet'}
                  </p>
                  <p className="mt-1 text-xs text-stone-500">
                    {tab === 'pending'
                      ? 'Any ambiguous guest note or AI fallback appears here automatically.'
                      : 'Applied, resolved, and dismissed guest requests are logged here.'}
                  </p>
                </div>
              ) : (
                <AnimatePresence mode="popLayout">
                  {visible.map((req) =>
                    req.status === 'needs_review' ? (
                      <PendingReviewCard
                        key={req.id}
                        request={req}
                        rooms={rooms}
                        busy={busyId === req.id}
                        onResolve={async (payload) => {
                          setBusyId(req.id)
                          try {
                            await onResolve(req.id, payload)
                          } finally {
                            setBusyId(null)
                          }
                        }}
                      />
                    ) : (
                      <motion.div
                        key={req.id}
                        layout
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="rounded-2xl border border-stoneborder bg-linen p-4 shadow-sm"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full border border-stoneborder bg-travertine px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-stone-700">
                            {req.status}
                          </span>
                          <span className="text-xs text-stone-500">
                            {formatRelativeTime(req.created_at)}
                          </span>
                        </div>
                        <p className="mt-2 text-sm font-medium text-obsidian">
                          “{req.raw_text}”
                        </p>
                        {req.resolved_room_number ? (
                          <p className="mt-1.5 text-xs text-emerald-800">
                            Applied to Room {req.resolved_room_number} ·{' '}
                            {req.created_tasks.length} task(s)
                          </p>
                        ) : req.review_reason ? (
                          <p className="mt-1.5 text-xs text-stone-500">{req.review_reason}</p>
                        ) : null}
                      </motion.div>
                    ),
                  )}
                </AnimatePresence>
              )}
            </div>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  )
}

function PendingReviewCard({
  request,
  rooms,
  busy,
  onResolve,
}: {
  request: GuestRequestItem
  rooms: Room[]
  busy: boolean
  onResolve: (payload: {
    action: 'approve' | 'dismiss'
    room_id?: number | null
    items?: ProposedAction[]
  }) => Promise<void>
}) {
  const [roomId, setRoomId] = useState<number | null>(request.resolved_room_id)
  const [items, setItems] = useState<ProposedAction[]>(() =>
    request.proposed_actions.length > 0
      ? request.proposed_actions
      : [{ title: request.raw_text.slice(0, 180), kind: 'guest_request' }],
  )
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setRoomId(request.resolved_room_id)
  }, [request.resolved_room_id])

  const handleApprove = async () => {
    if (!roomId) {
      setError('Select a target room before adding to the board.')
      return
    }
    const cleanItems = items.filter((i) => i.title.trim().length > 0)
    if (cleanItems.length === 0) {
      setError('Include at least one non-empty task or note.')
      return
    }
    setError(null)
    await onResolve({
      action: 'approve',
      room_id: roomId,
      items: cleanItems.map((i) => ({ title: i.title.trim(), kind: i.kind })),
    })
  }

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 24 }}
      className="rounded-2xl border border-rose-200 bg-linen p-4 shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-900">
          <AlertCircle className="h-3.5 w-3.5" />
          Needs Staff Review
        </span>
        <span className="text-xs text-stone-500">
          {formatRelativeTime(request.created_at)}
        </span>
      </div>

      <blockquote className="mt-2.5 rounded-xl bg-travertine px-3.5 py-2.5 text-sm font-medium text-obsidian">
        “{request.raw_text}”
      </blockquote>

      {request.review_reason ? (
        <p className="mt-2 text-xs text-rose-800">{request.review_reason}</p>
      ) : null}

      {/* Room Picker */}
      <div className="mt-3">
        <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
          Assign to Room
        </p>
        <div className="flex flex-wrap gap-1.5">
          {rooms.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => {
                setRoomId(r.id)
                setError(null)
              }}
              className={`rounded-lg border px-2.5 py-1 font-mono text-xs font-semibold transition ${
                roomId === r.id
                  ? 'border-emeralddeep bg-emeralddeep text-white'
                  : 'border-stoneborder bg-travertine text-stone-700 hover:border-stone-400'
              }`}
            >
              {r.room_number}
            </button>
          ))}
        </div>
      </div>

      {/* Editable Proposed Items */}
      <div className="mt-3 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider text-stone-500">
            Tasks / Notes to Create
          </p>
          <button
            type="button"
            onClick={() =>
              setItems((prev) => [...prev, { title: '', kind: 'guest_request' }])
            }
            className="inline-flex items-center gap-1 text-xs font-semibold text-emeraldmid hover:underline"
          >
            <Plus className="h-3.5 w-3.5" />
            Add item
          </button>
        </div>

        {items.map((item, idx) => (
          <div key={idx} className="flex flex-col gap-1.5 rounded-xl border border-stoneborder bg-travertine/50 p-2 sm:flex-row sm:items-center">
            <input
              type="text"
              value={item.title}
              onChange={(e) => {
                const val = e.target.value
                setItems((prev) =>
                  prev.map((row, i) => (i === idx ? { ...row, title: val } : row)),
                )
              }}
              placeholder="Task or note title"
              className="min-h-[38px] flex-1 rounded-lg border border-stoneborder bg-white px-2.5 text-xs text-obsidian focus:border-emeralddeep focus:outline-none"
            />
            <div className="flex items-center gap-1.5">
              <select
                value={item.kind}
                onChange={(e) => {
                  const kind = e.target.value as TaskKind
                  setItems((prev) =>
                    prev.map((row, i) => (i === idx ? { ...row, kind } : row)),
                  )
                }}
                aria-label="Item type"
                className="min-h-[38px] rounded-lg border border-stoneborder bg-white px-2 text-xs font-medium text-stone-800"
              >
                {(['guest_request', 'note', 'cleaning'] as TaskKind[]).map((k) => (
                  <option key={k} value={k}>
                    {TASK_KIND_META[k].label}
                  </option>
                ))}
              </select>
              {items.length > 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setItems((prev) => prev.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove item"
                  className="rounded-lg p-1.5 text-stone-400 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>

      {error ? <p className="mt-2 text-xs font-medium text-rose-700">{error}</p> : null}

      <div className="mt-4 flex gap-2">
        <motion.button
          type="button"
          whileTap={{ scale: 0.97 }}
          disabled={busy}
          onClick={handleApprove}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emeralddeep px-3.5 text-xs font-semibold text-white transition hover:bg-emeraldmid disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
          Approve & Add to Board
        </motion.button>
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolve({ action: 'dismiss' })}
          className="min-h-[42px] rounded-xl border border-stoneborder bg-travertine px-3.5 text-xs font-semibold text-stone-700 transition hover:bg-stone-200/70 disabled:opacity-60"
        >
          Dismiss
        </button>
      </div>
    </motion.div>
  )
}
