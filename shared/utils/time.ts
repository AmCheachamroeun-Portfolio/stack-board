import { addDays, parseISO, startOfWeek } from 'date-fns'
import { toDateKey } from './dates'

export const MIN_ENTRY = 60
export const MAX_ENTRY = 24 * 3600

/** "2h 05m", "45m", "<1m" for something that did happen but not for long. */
export function formatDuration(seconds: number) {
  if (seconds <= 0) return '0m'
  if (seconds < 60) return '<1m'
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return `${rest}m`
  return rest ? `${hours}h ${String(rest).padStart(2, '0')}m` : `${hours}h`
}

/** A running clock: "0:04:09". */
export function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/**
 * Reads "1h 30m", "90m", "1.5h" or "1:30" as seconds. A bare number is refused: "30" could mean either
 * half an hour or more than a day.
 */
export function parseDuration(input: string): number | null {
  const text = input.trim().toLowerCase().replace(',', '.')
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(text)
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60
  const units = /^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?))?\s*(?:(\d+)\s*(?:m|min|mins|minutes?)?)?$/.exec(text)
  if (!units?.[1] && !/m(in|ins|inutes?)?$/.test(text)) return null
  if (!units) return null
  return Math.round(Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60)
}

export function durationError(seconds: number | null) {
  if (seconds === null) return 'Enter a duration such as 1h 30m, 45m or 1:30.'
  if (seconds < MIN_ENTRY || seconds > MAX_ENTRY) return 'Enter between 1 minute and 24 hours.'
  return ''
}

/** Seconds since a server timestamp, measured with this device's clock corrected by `offset` (server − local). */
export function elapsedSeconds(startedAt: string, now: number, offset = 0) {
  return Math.max(0, Math.floor((now + offset - Date.parse(startedAt)) / 1000))
}

/** The seven calendar days of the Monday-first week containing `day` (a yyyy-MM-dd key), moved by whole weeks. */
export function weekDays(day: string, shift = 0) {
  const monday = addDays(startOfWeek(parseISO(day), { weekStartsOn: 1 }), shift * 7)
  return Array.from({ length: 7 }, (_, i) => toDateKey(addDays(monday, i)))
}

export function totalByDay(entries: { work_date: string; duration_seconds: number | null }[]) {
  const totals: Record<string, number> = {}
  for (const entry of entries) totals[entry.work_date] = (totals[entry.work_date] ?? 0) + (entry.duration_seconds ?? 0)
  return totals
}

/** Where a task stands against its estimate. Null without an estimate. */
export function againstEstimate(estimateHours: number | null, seconds: number) {
  if (!estimateHours) return null
  const estimate = Math.round(estimateHours * 3600)
  return {
    estimate,
    remaining: Math.max(0, estimate - seconds),
    over: Math.max(0, seconds - estimate),
    percent: Math.min(100, Math.round((seconds / estimate) * 100)),
  }
}
