import { useEffect, useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { History, Loader2, Play, RefreshCw, X } from 'lucide-react'
import { fetchBookingEvents } from '../api'
import type { BookingEventBatchOut, BookingEventResult } from '../types'
import { SPRING_SHEET, formatRelativeTime, useIsMobile } from '../utils'

interface BookingEventsSheetProps {
  open: boolean
  onClose: () => void
  onIngest: (jsonl: string) => Promise<BookingEventBatchOut>
}

const SAMPLE_JSONL = `{"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}
{"event_id": "e1", "type": "checkout", "room": "101", "occurred_at": "2027-01-10T10:00:00Z"}
{"event_id": "e2", "type": "checkin", "room": "102", "occurred_at": "2027-01-10T14:00:00Z"}
{"event_id": "e3", "type": "checkout", "room": "102", "occurred_at": "2027-01-10T09:00:00Z"}`

export function BookingEventsSheet({
  open,
  onClose,
  onIngest,
}: BookingEventsSheetProps) {
  const isMobile = useIsMobile()
  const [jsonl, setJsonl] = useState(SAMPLE_JSONL)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [batchResult, setBatchResult] = useState<BookingEventBatchOut | null>(null)
  const [history, setHistory] = useState<BookingEventResult[]>([])
  const [historyLoading, setHistoryLoading] = useState(false)

  const loadHistory = async () => {
    setHistoryLoading(true)
    try {
      const items = await fetchBookingEvents()
      setHistory(items)
    } catch {
      // Non-blocking history preview
    } finally {
      setHistoryLoading(false)
    }
  }

  useEffect(() => {
    if (open) {
      void loadHistory()
    }
  }, [open])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!jsonl.trim()) return
    setError(null)
    setSubmitting(true)
    try {
      const res = await onIngest(jsonl)
      setBatchResult(res)
      await loadHistory()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to process booking events.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-4">
          <motion.div
            key="events-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-obsidian/40 backdrop-blur-[2px]"
          />

          <motion.section
            key="events-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Booking event stream simulator"
            initial={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={SPRING_SHEET}
            className="relative z-50 flex max-h-[90vh] w-full flex-col overflow-hidden rounded-t-3xl border border-stoneborder bg-travertine shadow-2xl md:max-w-2xl md:rounded-3xl"
          >
            <div className="flex items-start justify-between border-b border-stoneborder bg-linen px-5 py-4 md:px-6 md:py-5">
              <div>
                <h2 className="font-serif text-2xl font-medium text-obsidian">
                  Booking Updates Stream
                </h2>
                <p className="text-xs text-stone-600">
                  Idempotent by <code className="font-mono">event_id</code> and ordered by{' '}
                  <code className="font-mono">occurred_at</code> so duplicate or late events never
                  corrupt room state.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close booking updates"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-stoneborder bg-travertine text-stone-600 hover:text-obsidian"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 md:px-6">
              <form onSubmit={handleSubmit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <label
                    htmlFor="booking-jsonl"
                    className="text-xs font-semibold uppercase tracking-wider text-stone-500"
                  >
                    JSONL Events
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setJsonl(SAMPLE_JSONL)
                      setBatchResult(null)
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emeraldmid hover:underline"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reset to sample 4 events
                  </button>
                </div>

                <textarea
                  id="booking-jsonl"
                  rows={5}
                  value={jsonl}
                  onChange={(e) => setJsonl(e.target.value)}
                  className="w-full rounded-2xl border border-stone-800 bg-obsidian p-3.5 font-mono text-xs leading-relaxed text-emerald-100 focus:border-emerald-500 focus:outline-none"
                />

                {error ? (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {error}
                  </p>
                ) : null}

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  disabled={submitting || !jsonl.trim()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emeralddeep px-4 text-sm font-semibold text-white transition hover:bg-emeraldmid disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4" />
                  )}
                  Apply Booking Events
                </motion.button>
              </form>

              {batchResult ? (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-2.5 rounded-2xl border border-stoneborder bg-linen p-4"
                >
                  <div className="flex flex-wrap gap-2 text-xs font-semibold">
                    <span className="rounded-lg bg-emerald-100 px-2.5 py-1 text-emerald-900">
                      Applied: {batchResult.applied}
                    </span>
                    <span className="rounded-lg bg-stone-200 px-2.5 py-1 text-stone-800">
                      Duplicates ignored: {batchResult.duplicates_ignored}
                    </span>
                    <span className="rounded-lg bg-amber-100 px-2.5 py-1 text-amber-900">
                      Stale ignored: {batchResult.stale_ignored}
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {batchResult.results.map((r, i) => (
                      <div
                        key={`${r.event_id}-${i}`}
                        className="flex flex-col gap-1 rounded-xl border border-stone-200 bg-travertine/60 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="font-mono text-obsidian">
                          <span className="font-semibold">{r.event_id}</span> · Room {r.room} ·{' '}
                          {r.type}
                        </div>
                        <span
                          className={`inline-flex w-fit rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            r.outcome === 'applied'
                              ? 'bg-emerald-100 text-emerald-900'
                              : r.outcome === 'stale_ignored'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-stone-200 text-stone-800'
                          }`}
                        >
                          {r.outcome}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              ) : null}

              {/* Persisted Booking Event Ledger */}
              <div className="rounded-2xl border border-stoneborder bg-linen p-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                    <History className="h-3.5 w-3.5" />
                    Persisted Event Log ({history.length})
                  </p>
                  {historyLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-stone-400" /> : null}
                </div>
                {history.length === 0 ? (
                  <p className="text-xs text-stone-500">No booking events recorded yet.</p>
                ) : (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto pr-1">
                    {history.map((item) => (
                      <div
                        key={`${item.event_id}-${item.occurred_at}-${item.outcome}`}
                        className="flex flex-col gap-1 rounded-xl border border-stone-200 bg-travertine/50 px-3 py-2 text-xs sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div className="min-w-0">
                          <p className="font-mono font-semibold text-obsidian">
                            {item.event_id} · Room {item.room} · {item.type}
                          </p>
                          <p className="truncate text-[11px] text-stone-500">
                            {item.detail} ({formatRelativeTime(item.occurred_at)})
                          </p>
                        </div>
                        <span
                          className={`inline-flex w-fit shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            item.outcome === 'applied'
                              ? 'bg-emerald-100 text-emerald-900'
                              : item.outcome === 'stale_ignored'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-stone-200 text-stone-800'
                          }`}
                        >
                          {item.outcome}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  )
}
