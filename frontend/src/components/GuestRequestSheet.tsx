import { useState, type FormEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react'
import type { GuestRequestItem, Room } from '../types'
import { SPRING_SHEET, TASK_KIND_META, useIsMobile } from '../utils'

interface GuestRequestSheetProps {
  open: boolean
  rooms: Room[]
  onClose: () => void
  onSubmit: (message: string, roomNumber: string | null) => Promise<GuestRequestItem>
  onOpenReviewQueue: () => void
  onOpenRoom: (roomId: number) => void
}

const SAMPLE_PROMPTS: { label: string; message: string; roomNumber: string | null }[] = [
  {
    label: 'Extra towels + skip cleaning (101)',
    message: 'Can I have extra towels, and please skip cleaning today.',
    roomNumber: '101',
  },
  {
    label: 'Pillows & robes (auto-detect 204)',
    message: 'Room 204 would love two extra firm pillows and fresh bathrobes.',
    roomNumber: null,
  },
  {
    label: 'Ambiguous request (triggers review)',
    message: 'Please bring extra sparkling water right away.',
    roomNumber: null,
  },
  {
    label: 'Unknown room 208 (triggers review)',
    message: 'Could you drop off extra blankets to room 208 tonight?',
    roomNumber: null,
  },
  {
    label: 'Off-topic test (ignored)',
    message: 'What is the capital city of Japan?',
    roomNumber: null,
  },
]

export function GuestRequestSheet({
  open,
  rooms,
  onClose,
  onSubmit,
  onOpenReviewQueue,
  onOpenRoom,
}: GuestRequestSheetProps) {
  const isMobile = useIsMobile()
  const [message, setMessage] = useState('')
  const [selectedRoom, setSelectedRoom] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<GuestRequestItem | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!message.trim()) return
    setError(null)
    setResult(null)
    setSubmitting(true)
    try {
      const outcome = await onSubmit(message.trim(), selectedRoom)
      setResult(outcome)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process guest request.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleReset = () => {
    setMessage('')
    setSelectedRoom(null)
    setError(null)
    setResult(null)
  }

  return (
    <AnimatePresence>
      {open ? (
        <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center md:p-4">
          <motion.div
            key="guest-req-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-obsidian/40 backdrop-blur-[2px]"
          />

          <motion.section
            key="guest-req-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Guest request AI assistant"
            initial={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={isMobile ? { y: 0 } : { opacity: 1, scale: 1, y: 0 }}
            exit={isMobile ? { y: '100%' } : { opacity: 0, scale: 0.96, y: 12 }}
            transition={SPRING_SHEET}
            className="relative z-50 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-3xl border border-stoneborder bg-travertine shadow-2xl md:max-w-xl md:rounded-3xl"
          >
            <div className="flex items-start justify-between border-b border-stoneborder bg-linen px-5 py-4 md:px-6 md:py-5">
              <div>
                <div className="inline-flex items-center gap-1.5 rounded-full bg-emeralddeep/10 px-2.5 py-0.5 text-xs font-semibold text-emeralddeep">
                  <Sparkles className="h-3.5 w-3.5" />
                  AI Concierge Triage
                </div>
                <h2 className="mt-1.5 font-serif text-2xl font-medium text-obsidian">
                  Log a guest request
                </h2>
                <p className="text-xs text-stone-600">
                  Turns natural requests into room tasks or notes — or holds unclear ones for
                  staff review.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close guest request dialog"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-stoneborder bg-travertine text-stone-600 transition hover:text-obsidian"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 md:px-6">
              {/* Quick samples */}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-stone-500">
                  Quick test phrases
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_PROMPTS.map((sample) => (
                    <button
                      key={sample.label}
                      type="button"
                      onClick={() => {
                        setMessage(sample.message)
                        setSelectedRoom(sample.roomNumber)
                        setResult(null)
                        setError(null)
                      }}
                      className="rounded-lg border border-stoneborder bg-linen px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:border-emeralddeep hover:text-emeralddeep"
                    >
                      {sample.label}
                    </button>
                  ))}
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="guest-message-input"
                    className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-stone-500"
                  >
                    Guest Message
                  </label>
                  <textarea
                    id="guest-message-input"
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder='e.g. "Can I have extra towels, and please skip cleaning today."'
                    className="w-full rounded-2xl border border-stoneborder bg-linen p-3.5 text-sm text-obsidian placeholder:text-stone-400 focus:border-emeralddeep focus:outline-none"
                  />
                </div>

                <div>
                  <p className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
                    Room (Optional — AI can detect from text)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedRoom(null)}
                      className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                        selectedRoom === null
                          ? 'border-obsidian bg-obsidian text-white'
                          : 'border-stoneborder bg-linen text-stone-600'
                      }`}
                    >
                      Auto-detect
                    </button>
                    {rooms.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setSelectedRoom(r.room_number)}
                        title={`Room ${r.room_number} (${r.status})`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                          selectedRoom === r.room_number
                            ? 'border-emeralddeep bg-emeralddeep text-white'
                            : 'border-stoneborder bg-linen text-stone-700 hover:border-stone-400'
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            r.status === 'occupied'
                              ? 'bg-emerald-500'
                              : r.status === 'dirty'
                                ? 'bg-amber-500'
                                : 'bg-stone-300'
                          }`}
                        />
                        {r.room_number}
                      </button>
                    ))}
                  </div>
                </div>

                {error ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                    {error}
                  </div>
                ) : null}

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.98 }}
                  disabled={!message.trim() || submitting}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emeralddeep px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-emeraldmid disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Analyzing request...
                    </>
                  ) : (
                    <>
                      <Send className="h-4 w-4" />
                      Triage & Send to Board
                    </>
                  )}
                </motion.button>
              </form>

              {/* Result Feedback */}
              <AnimatePresence mode="wait">
                {submitting ? (
                  <motion.div
                    key="analyzing-card"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emeralddeep/10 text-emeralddeep">
                        <Sparkles className="h-4 w-4 animate-pulse" />
                      </span>
                      <div>
                        <p className="text-sm font-semibold text-emerald-950">
                          Reading guest note & checking room context...
                        </p>
                        <p className="text-xs text-emerald-800/80">
                          Low-confidence or ambiguous items automatically go to staff review.
                        </p>
                      </div>
                    </div>
                  </motion.div>
                ) : result ? (
                  <motion.div
                    key={`result-${result.id}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className={`rounded-2xl border p-4 ${
                      result.status === 'applied'
                        ? 'border-emerald-300 bg-emerald-50/80'
                        : result.status === 'rejected'
                          ? 'border-amber-300 bg-amber-50/85'
                          : 'border-rose-300 bg-rose-50/85'
                    }`}
                  >
                    {result.status === 'applied' ? (
                      <>
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-emerald-900">
                            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-700" />
                            <div>
                              <p className="text-sm font-semibold">
                                Added to Room {result.resolved_room_number}
                              </p>
                              <p className="text-xs text-emerald-800/80">
                                {result.confidence !== null
                                  ? `Confidence ${(result.confidence * 100).toFixed(0)}%`
                                  : 'Verified'}{' '}
                                {result.llm_model ? `· ${result.llm_model}` : ''}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1.5">
                          {result.created_tasks.map((t) => (
                            <div
                              key={t.id}
                              className="flex items-center justify-between rounded-lg border border-emerald-200/80 bg-white px-3 py-2 text-xs"
                            >
                              <span className="font-medium text-obsidian">{t.title}</span>
                              <span
                                className={`rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${TASK_KIND_META[t.kind].pillClass}`}
                              >
                                {TASK_KIND_META[t.kind].label}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          {result.resolved_room_id ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose()
                                onOpenRoom(result.resolved_room_id!)
                              }}
                              className="inline-flex items-center gap-1 rounded-xl bg-emeralddeep px-3.5 py-2 text-xs font-semibold text-white hover:bg-emeraldmid"
                            >
                              Inspect Room {result.resolved_room_number}
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={handleReset}
                            className="rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900"
                          >
                            Log Another
                          </button>
                        </div>
                      </>
                    ) : result.status === 'rejected' ? (
                      <>
                        <div className="flex items-start gap-2.5 text-amber-950">
                          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                          <div>
                            <p className="text-sm font-semibold">
                              Hotel & Room Requests Only
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-amber-900/90">
                              {result.review_reason ||
                                'This assistant only answers hotel, room, and housekeeping requests for this property.'}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={handleReset}
                            className="rounded-xl border border-amber-300 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950"
                          >
                            Ask About Your Room
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-start gap-2.5 text-rose-950">
                          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                          <div>
                            <p className="text-sm font-semibold">
                              Saved to Staff Review Queue
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-rose-900/90">
                              {result.review_reason ||
                                'The request needed human confirmation and was saved safely without guessing.'}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onClose()
                              onOpenReviewQueue()
                            }}
                            className="inline-flex items-center gap-1 rounded-xl bg-rose-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-900"
                          >
                            Open Review Queue
                            <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleReset}
                            className="rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-900"
                          >
                            Send Another
                          </button>
                        </div>
                      </>
                    )}
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </div>
          </motion.section>
        </div>
      ) : null}
    </AnimatePresence>
  )
}
