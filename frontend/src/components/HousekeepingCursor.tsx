import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValue, useSpring } from 'framer-motion'

interface ClickBurst {
  id: number
  x: number
  y: number
  kind: 'left' | 'right'
}

export function HousekeepingCursor() {
  const [enabled, setEnabled] = useState(false)
  const [visible, setVisible] = useState(false)
  const [isHoveringInteractive, setIsHoveringInteractive] = useState(false)
  const [clickState, setClickState] = useState<'idle' | 'left' | 'right'>('idle')
  const [scrollDir, setScrollDir] = useState<'idle' | 'up' | 'down'>('idle')
  const [bursts, setBursts] = useState<ClickBurst[]>([])

  const mouseX = useMotionValue(-100)
  const mouseY = useMotionValue(-100)

  const smoothX = useSpring(mouseX, { stiffness: 700, damping: 40, mass: 0.28 })
  const smoothY = useSpring(mouseY, { stiffness: 700, damping: 40, mass: 0.28 })

  const scrollTimerRef = useRef<number | null>(null)
  const clickTimerRef = useRef<number | null>(null)
  const burstTimersRef = useRef<Set<number>>(new Set())
  const burstIdRef = useRef(0)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const finePointer = window.matchMedia('(pointer: fine) and (hover: hover)')
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateEnabled = () => {
      setEnabled(finePointer.matches && !reducedMotion.matches)
    }
    updateEnabled()
    finePointer.addEventListener('change', updateEnabled)
    reducedMotion.addEventListener('change', updateEnabled)
    return () => {
      finePointer.removeEventListener('change', updateEnabled)
      reducedMotion.removeEventListener('change', updateEnabled)
    }
  }, [])

  useEffect(() => {
    if (!enabled) {
      document.documentElement.classList.remove('hk-custom-cursor')
      return
    }

    document.documentElement.classList.add('hk-custom-cursor')

    const onMouseMove = (e: MouseEvent) => {
      mouseX.set(e.clientX)
      mouseY.set(e.clientY)
      setVisible(true)

      const target = e.target
      const interactive =
        target instanceof Element
          ? Boolean(
              target.closest('button, a, [role="button"], input, textarea, select, label'),
            )
          : false
      setIsHoveringInteractive(interactive)
    }

    const onMouseLeave = () => setVisible(false)

    const spawnBurst = (x: number, y: number, kind: 'left' | 'right') => {
      const id = ++burstIdRef.current
      setBursts((prev) => [...prev.slice(-4), { id, x, y, kind }])
      const timerId = window.setTimeout(() => {
        burstTimersRef.current.delete(timerId)
        setBursts((prev) => prev.filter((b) => b.id !== id))
      }, 420)
      burstTimersRef.current.add(timerId)
    }

    const onMouseDown = (e: MouseEvent) => {
      const kind = e.button === 2 ? 'right' : 'left'
      setClickState(kind)
      spawnBurst(e.clientX, e.clientY, kind)
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current)
      }
      clickTimerRef.current = window.setTimeout(() => {
        setClickState('idle')
      }, 260)
    }

    const onContextMenu = (e: MouseEvent) => {
      // Respond visually without blocking native context menu or disturbing UI
      setClickState('right')
      spawnBurst(e.clientX, e.clientY, 'right')
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current)
      }
      clickTimerRef.current = window.setTimeout(() => {
        setClickState('idle')
      }, 320)
    }

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) < 1) return
      setScrollDir(e.deltaY > 0 ? 'down' : 'up')
      if (scrollTimerRef.current !== null) {
        window.clearTimeout(scrollTimerRef.current)
      }
      scrollTimerRef.current = window.setTimeout(() => {
        setScrollDir('idle')
      }, 190)
    }

    window.addEventListener('mousemove', onMouseMove, { passive: true })
    document.addEventListener('mouseleave', onMouseLeave)
    window.addEventListener('mousedown', onMouseDown, { passive: true })
    window.addEventListener('contextmenu', onContextMenu, { passive: true })
    window.addEventListener('wheel', onWheel, { passive: true })

    return () => {
      document.documentElement.classList.remove('hk-custom-cursor')
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseleave', onMouseLeave)
      window.removeEventListener('mousedown', onMouseDown)
      window.removeEventListener('contextmenu', onContextMenu)
      window.removeEventListener('wheel', onWheel)
      if (scrollTimerRef.current !== null) window.clearTimeout(scrollTimerRef.current)
      if (clickTimerRef.current !== null) window.clearTimeout(clickTimerRef.current)
      burstTimersRef.current.forEach((timerId) => window.clearTimeout(timerId))
      burstTimersRef.current.clear()
    }
  }, [enabled, mouseX, mouseY])

  if (!enabled) return null

  const toolRotate =
    clickState === 'left'
      ? -22
      : clickState === 'right'
        ? 360
        : scrollDir === 'down'
          ? 18
          : scrollDir === 'up'
            ? -18
            : isHoveringInteractive
              ? -8
              : 0

  const toolScale =
    clickState === 'left'
      ? 0.84
      : clickState === 'right'
        ? 1.18
        : isHoveringInteractive
          ? 1.12
          : 1

  const scrollOffsetY = scrollDir === 'down' ? 5 : scrollDir === 'up' ? -5 : 0

  return (
    <div
      aria-hidden="true"
      data-testid="housekeeping-cursor"
      data-scroll-dir={scrollDir}
      data-click-state={clickState}
      className="pointer-events-none fixed inset-0 z-[9999] overflow-hidden"
    >
      {/* Click Ripple / Sparkle Bursts */}
      <AnimatePresence>
        {bursts.map((burst) => (
          <motion.span
            key={burst.id}
            initial={{ opacity: 0.9, scale: 0.3 }}
            animate={{ opacity: 0, scale: burst.kind === 'right' ? 2.1 : 1.55 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.38, ease: 'easeOut' }}
            style={{ left: burst.x - 14, top: burst.y - 14 }}
            className={`fixed h-7 w-7 rounded-full border-2 ${
              burst.kind === 'right'
                ? 'border-amber-500 bg-amber-400/20'
                : 'border-emerald-600 bg-emerald-500/20'
            }`}
          />
        ))}
      </AnimatePresence>

      {/* Fork-Style Housekeeping Tool Pointer */}
      <motion.div
        style={{
          x: smoothX,
          y: smoothY,
          opacity: visible ? 1 : 0,
        }}
        className="fixed left-0 top-0"
      >
        <motion.div
          animate={{
            rotate: toolRotate,
            scale: toolScale,
            y: scrollOffsetY,
          }}
          transition={
            clickState === 'right'
              ? { duration: 0.34, ease: 'easeOut' }
              : { type: 'spring', stiffness: 460, damping: 24 }
          }
          style={{ transformOrigin: '4px 4px' }}
          className="relative -translate-x-1 -translate-y-1 select-none drop-shadow-[0_3px_6px_rgba(14,46,36,0.35)]"
        >
          {/* Crisp Fork-like Emoji Badge + Scroll Motion Trail */}
          <div className="relative flex items-center justify-center">
            {isHoveringInteractive ? (
              <span className="absolute -left-1.5 -top-1.5 h-5 w-5 rounded-full border border-emerald-500/60 bg-emerald-400/20" />
            ) : null}
            <span
              className="inline-block -rotate-45 text-[24px] leading-none"
              role="img"
              aria-label="Housekeeping fork cursor"
            >
              🍴
            </span>
          </div>

          {/* Scroll direction micro-indicator */}
          <AnimatePresence>
            {scrollDir !== 'idle' ? (
              <motion.span
                key={scrollDir}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.6 }}
                className="absolute left-5 top-5 rounded-full bg-emeralddeep px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-200 shadow"
              >
                {scrollDir === 'down' ? '↓' : '↑'}
              </motion.span>
            ) : null}
          </AnimatePresence>
        </motion.div>
      </motion.div>
    </div>
  )
}
