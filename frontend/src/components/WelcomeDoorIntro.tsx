import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { KeyRound, Sparkles } from 'lucide-react'
import { AlphaButlerLogo } from './AlphaButlerLogo'

interface WelcomeDoorIntroProps {
  durationMs?: number
  onComplete?: () => void
}

const WITTY_STEPS = [
  {
    headline: 'Checking under the pillows…',
    subtext: 'Searching for rogue phone chargers and misplaced room keys.',
  },
  {
    headline: 'Translating guest notes…',
    subtext: 'Balancing “extra towels ASAP” with “please skip cleaning today.”',
  },
  {
    headline: 'Polishing the brass handle…',
    subtext: 'Alpha_ Butler door unlocking automatically — no keycard tap required.',
  },
]

export function WelcomeDoorIntro({
  durationMs = 3700,
  onComplete,
}: WelcomeDoorIntroProps) {
  const [phase, setPhase] = useState<'loading' | 'opening' | 'done'>(() =>
    durationMs <= 0 ? 'done' : 'loading',
  )
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (durationMs <= 0) {
      setPhase('done')
      onComplete?.()
      return
    }

    const loadDuration = Math.max(200, Math.round(durationMs * 0.74))
    const openDuration = Math.max(150, durationMs - loadDuration)
    const start = performance.now()
    let rafId = 0

    const tick = (now: number) => {
      const elapsed = now - start
      const pct = Math.min(100, Math.round((elapsed / loadDuration) * 100))
      setProgress(pct)
      if (elapsed < loadDuration) {
        rafId = window.requestAnimationFrame(tick)
      }
    }

    rafId = window.requestAnimationFrame(tick)

    const openTimer = window.setTimeout(() => {
      setProgress(100)
      setPhase('opening')
    }, loadDuration)

    const doneTimer = window.setTimeout(() => {
      setPhase('done')
      onComplete?.()
    }, loadDuration + openDuration)

    return () => {
      window.cancelAnimationFrame(rafId)
      window.clearTimeout(openTimer)
      window.clearTimeout(doneTimer)
    }
  }, [durationMs, onComplete])

  // First glimpse (0–18%): show the Alpha_ Butler logo spotlight BEFORE the 3 witty lines start
  const stepIndex =
    progress < 18
      ? -1
      : progress < 46
        ? 0
        : progress < 74
          ? 1
          : 2
  const activeMessage = stepIndex >= 0 ? WITTY_STEPS[stepIndex] : null

  return (
    <AnimatePresence>
      {phase !== 'done' ? (
        <motion.div
          key="hotel-welcome-overlay"
          role="status"
          aria-label="Opening Alpha_ Butler"
          initial={{ opacity: 1 }}
          animate={{ opacity: phase === 'opening' ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: 'easeInOut' }}
          style={{ perspective: 1400 }}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-emeralddeep"
        >
          {/* Ambient radial glow behind the doors */}
          <motion.div
            animate={{
              opacity: phase === 'opening' ? 1 : 0.48,
              scale: phase === 'opening' ? 1.25 : 1,
            }}
            transition={{ duration: 0.8 }}
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(244,241,234,0.22)_0%,rgba(14,46,36,0.96)_62%)]"
          />

          {/* Left & Right 3D Swinging Hotel Double Doors */}
          <div className="pointer-events-none absolute inset-0 flex">
            <motion.div
              initial={{ rotateY: 0 }}
              animate={{ rotateY: phase === 'opening' ? -84 : 0 }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: 'left center', transformStyle: 'preserve-3d' }}
              className="relative h-full w-1/2 border-r border-amber-200/20 bg-gradient-to-br from-[#144536] via-[#0E2E24] to-[#081C16] shadow-2xl"
            >
              <div className="absolute inset-6 rounded-2xl border border-amber-200/15 sm:inset-12" />
              <div className="absolute right-4 top-1/2 flex -translate-y-1/2 items-center gap-1 sm:right-8">
                <div className="h-2.5 w-10 rounded-full bg-gradient-to-r from-[#B8793A] to-amber-300 shadow-md sm:w-14" />
                <div className="h-7 w-2.5 rounded-full bg-[#B8793A]" />
              </div>
            </motion.div>

            <motion.div
              initial={{ rotateY: 0 }}
              animate={{ rotateY: phase === 'opening' ? 84 : 0 }}
              transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
              style={{ transformOrigin: 'right center', transformStyle: 'preserve-3d' }}
              className="relative h-full w-1/2 border-l border-amber-200/20 bg-gradient-to-bl from-[#144536] via-[#0E2E24] to-[#081C16] shadow-2xl"
            >
              <div className="absolute inset-6 rounded-2xl border border-amber-200/15 sm:inset-12" />
              <div className="absolute left-4 top-1/2 flex -translate-y-1/2 items-center gap-1 sm:left-8">
                <div className="h-7 w-2.5 rounded-full bg-[#B8793A]" />
                <div className="h-2.5 w-10 rounded-full bg-gradient-to-l from-[#B8793A] to-amber-300 shadow-md sm:w-14" />
              </div>
            </motion.div>
          </div>

          {/* Center Doorplate: First-Glimpse Alpha_ Butler Crest + 3-Line Welcome Sequence */}
          <motion.div
            animate={
              phase === 'opening'
                ? { opacity: 0, scale: 1.08, y: -12 }
                : { opacity: 1, scale: 1, y: 0 }
            }
            transition={{ duration: 0.45 }}
            className="relative z-10 mx-4 w-full max-w-md rounded-3xl border border-[#B8793A]/45 bg-[#0A221A]/92 p-7 text-center shadow-[0_24px_60px_rgba(0,0,0,0.48)] backdrop-blur-md"
          >
            {/* First Glimpse: Chamfered Alpha_ Butler Logo */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              className="flex flex-col items-center"
            >
              <AlphaButlerLogo size="lg" tone="light" />
              <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#B8793A]/45 bg-[#B8793A]/15 px-3 py-1 text-[11px] font-semibold tracking-widest text-amber-200 uppercase">
                <KeyRound
                  className={`h-3.5 w-3.5 transition-colors ${
                    progress >= 95 ? 'text-emerald-300' : 'text-[#B8793A]'
                  }`}
                />
                Suite 000 · Concierge & Housekeeping
              </div>
            </motion.div>

            {/* Headline & Sequenced 3 Witty Lines */}
            <div className="mt-4 min-h-[76px]">
              <AnimatePresence mode="wait">
                {activeMessage === null ? (
                  <motion.div
                    key="first-glimpse-tagline"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                  >
                    <p className="font-serif text-xl italic text-amber-100">
                      At your service — opening the suite doors…
                    </p>
                    <p className="mt-1 text-xs text-emerald-200/75">
                      Fresh sheets, zero panic.
                    </p>
                  </motion.div>
                ) : (
                  <motion.div
                    key={activeMessage.headline}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22 }}
                  >
                    <p className="text-sm font-semibold text-emerald-100">
                      {activeMessage.headline}
                    </p>
                    <p className="mt-1 text-xs text-emerald-200/75">
                      {activeMessage.subtext}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Door Unlock Loading Bar */}
            <div className="mt-4">
              <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-amber-200/85">
                <span className="inline-flex items-center gap-1">
                  <Sparkles className="h-3 w-3 text-[#B8793A]" />
                  {phase === 'opening' ? 'Door Unlocked — Welcome In' : 'Preparing All Rooms'}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-[#B8793A]/35 bg-black/35 p-0.5">
                <motion.div
                  style={{ width: `${progress}%` }}
                  className="h-full rounded-full bg-gradient-to-r from-[#B8793A] via-amber-200 to-emerald-300"
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  )
}
