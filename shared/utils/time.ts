import { asciiDigits, localizeDigits, t } from './i18n'
import { addDays, parseISO, startOfWeek } from 'date-fns'
import { toDateKey } from './dates'

export const MIN_ENTRY = 60
export const MAX_ENTRY = 24 * 3600
/** A clock running this long was more likely forgotten than worked. */
export const LONG_TIMER = 12 * 3600

/** "2h 05m", "45m", "<1m" for something that did happen but not for long. */
export function formatDuration(seconds: number) {
  if (seconds <= 0) return t('{count}m', { count: 0 })
  if (seconds < 60) return t('<{count}m', { count: 1 })
  const minutes = Math.floor(seconds / 60)
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (!hours) return t('{count}m', { count: rest })
  return rest
    ? t('{hours}h {minutes}m', { hours, minutes: localizeDigits(String(rest).padStart(2, '0')) })
    : t('{count}h', { count: hours })
}

/** A running clock: "0:04:09". */
export function formatClock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return localizeDigits(
    `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`,
  )
}

/**
 * Reads "1h 30m", "90m", "1.5h" or "1:30" as seconds. A bare number is refused: "30" could mean either
 * half an hour or more than a day.
 */
export function parseDuration(input: string): number | null {
  const text = asciiDigits(input.trim().toLowerCase())
    .replaceAll('ម៉ោង', 'h')
    .replaceAll('នាទី', 'm')
    .replace(',', '.')
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(text)
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60
  const units = /^(?:(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?))?\s*(?:(\d+)\s*(?:m|min|mins|minutes?)?)?$/.exec(text)
  if (!units?.[1] && !/m(in|ins|inutes?)?$/.test(text)) return null
  if (!units) return null
  return Math.round(Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60)
}

export function durationError(seconds: number | null) {
  if (seconds === null) return t('Enter a duration such as 1h 30m, 45m or 1:30.')
  if (seconds < MIN_ENTRY || seconds > MAX_ENTRY) return t('Enter between 1 minute and 24 hours.')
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

/** Finished time per project, largest first. */
export function totalByProject(entries: { project_id: string; project_name: string; duration_seconds: number | null }[]) {
  const totals = new Map<string, { id: string; name: string; seconds: number }>()
  for (const entry of entries) {
    const row = totals.get(entry.project_id) ?? { id: entry.project_id, name: entry.project_name, seconds: 0 }
    row.seconds += entry.duration_seconds ?? 0
    totals.set(entry.project_id, row)
  }
  return [...totals.values()].filter((row) => row.seconds > 0).sort((a, b) => b.seconds - a.seconds)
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
