import { useEffect, useState } from 'react'
import type { Room, RoomStatus, TaskKind } from './types'

export const SPRING_CARD = {
  type: 'spring' as const,
  stiffness: 380,
  damping: 32,
  mass: 0.85,
}

export const SPRING_SHEET = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 34,
  mass: 0.9,
}

export const SPRING_PILL = {
  type: 'spring' as const,
  stiffness: 450,
  damping: 34,
}

export const STATUS_META: Record<
  RoomStatus,
  {
    label: string
    shortHint: string
    railClass: string
    badgeBg: string
    badgeText: string
    dotClass: string
    columnSurface: string
  }
> = {
  occupied: {
    label: 'Occupied',
    shortHint: 'Guest in residence',
    railClass: 'bg-slate-800',
    badgeBg: 'bg-slate-900 text-stone-50',
    badgeText: 'text-slate-800',
    dotClass: 'bg-slate-800',
    columnSurface: 'bg-white/65 border-stoneborder',
  },
  dirty: {
    label: 'Dirty',
    shortHint: 'Needs turnover clean',
    railClass: 'bg-amber-500',
    badgeBg: 'bg-amber-100 text-amber-900 border border-amber-300/70',
    badgeText: 'text-amber-800',
    dotClass: 'bg-amber-500',
    columnSurface: 'bg-amber-50/40 border-amber-200/70',
  },
  ready: {
    label: 'Ready',
    shortHint: 'Inspected & guest-ready',
    railClass: 'bg-emerald-600',
    badgeBg: 'bg-emerald-100 text-emerald-900 border border-emerald-300/70',
    badgeText: 'text-emerald-800',
    dotClass: 'bg-emerald-600',
    columnSurface: 'bg-emerald-50/35 border-emerald-200/70',
  },
}

export const TASK_KIND_META: Record<
  TaskKind,
  {
    label: string
    pillClass: string
  }
> = {
  cleaning: {
    label: 'Cleaning',
    pillClass: 'bg-amber-100/90 text-amber-900 border-amber-200',
  },
  guest_request: {
    label: 'Guest Request',
    pillClass: 'bg-sky-50 text-sky-900 border-sky-200',
  },
  note: {
    label: 'Note',
    pillClass: 'bg-stone-100 text-stone-800 border-stone-300/80',
  },
}

export function formatRelativeTime(iso: string | null): string {
  if (!iso) return 'Not recorded'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return 'Not recorded'

  const diffMs = Date.now() - date.getTime()
  const absMins = Math.round(Math.abs(diffMs) / 60000)
  if (absMins < 1) return 'Just now'
  if (absMins < 60) return `${absMins}m ago`
  const absHours = Math.round(absMins / 60)
  if (absHours < 24) return `${absHours}h ago`
  const absDays = Math.round(absHours / 24)
  return `${absDays}d ago`
}

export function formatArrivalTime(iso: string | null): string | null {
  if (!iso) return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function sortRoomsByPriority(rooms: Room[]): Room[] {
  return [...rooms].sort((a, b) => {
    if (a.arriving_today !== b.arriving_today) {
      return a.arriving_today ? -1 : 1
    }
    if (a.arriving_today && b.arriving_today) {
      const aTime = a.next_arrival_at ? new Date(a.next_arrival_at).getTime() : Number.MAX_SAFE_INTEGER
      const bTime = b.next_arrival_at ? new Date(b.next_arrival_at).getTime() : Number.MAX_SAFE_INTEGER
      if (aTime !== bTime) {
        return aTime - bTime
      }
    }
    return a.room_number.localeCompare(b.room_number)
  })
}

export function useIsMobile(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false
    }
    return window.matchMedia('(max-width: 767px)').matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return
    }
    const mq = window.matchMedia('(max-width: 767px)')
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches)
    setIsMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return isMobile
}
