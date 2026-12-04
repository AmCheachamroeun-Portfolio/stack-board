import { intlLocale } from './i18n'

/**
 * Dates on the timeline are calendar days with no time attached, so they are counted as whole day numbers in UTC.
 * No time zone or daylight saving change can then move a bar by a day.
 */
const DAY = 86_400_000
export const toDay = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY)
export const fromDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)

export type Zoom = 'day' | 'week' | 'month'
export const DAY_WIDTH: Record<Zoom, number> = { day: 40, week: 16, month: 5 }

export interface Dated {
  start_date: string | null
  due_date: string | null
}

/** `kind` says which dates the task really has; a missing end of the bar is drawn as open. */
export interface Span {
  start: number
  end: number
  kind: 'range' | 'due' | 'start'
}

export function spanOf(task: Dated): Span | null {
  const start = task.start_date ? toDay(task.start_date) : null
  const end = task.due_date ? toDay(task.due_date) : null
  if (start !== null && end !== null) return { start, end: Math.max(start, end), kind: 'range' }
  if (end !== null) return { start: end, end, kind: 'due' }
  if (start !== null) return { start, end: start, kind: 'start' }
  return null
}

export type DragMode = 'move' | 'start' | 'end'

/**
 * The date change for moving a bar, or one of its ends, by whole days. A start can never pass the deadline.
 * Returns null when nothing would change.
 */
export function reschedule(task: Dated, mode: DragMode, days: number): Partial<Dated> | null {
  const span = spanOf(task)
  if (!span || !days) return null
  if (mode === 'move')
    return {
      ...(task.start_date && { start_date: fromDay(toDay(task.start_date) + days) }),
      ...(task.due_date && { due_date: fromDay(toDay(task.due_date) + days) }),
    }
  if (mode === 'start') {
    const next = fromDay(Math.min(span.start + days, span.end))
    // Pulling the start out of a deadline-only task gives it a start date.
    return next === (task.start_date ?? fromDay(span.start)) ? null : { start_date: next }
  }
  const next = fromDay(Math.max(span.end + days, span.start))
  return next === (task.due_date ?? fromDay(span.end)) ? null : { due_date: next }
}

/** Days that fit a screen at each zoom, so a project with few dates still fills the chart. */
const MINIMUM: Record<Zoom, number> = { day: 42, week: 112, month: 366 }
/** Dates further from today than this are cut off rather than drawing years of empty chart. */
const REACH = { back: 730, ahead: 1461 }

const weekday = (day: number) => new Date(day * DAY).getUTCDay()
const mondayOf = (day: number) => day - ((weekday(day) + 6) % 7)
const monthStart = (day: number) => toDay(`${fromDay(day).slice(0, 7)}-01`)

/** First and last day drawn. Always includes today, and starts on a Monday (or the first of a month). */
export function timelineRange(spans: Span[], today: number, zoom: Zoom) {
  let first = today
  let last = today
  for (const span of spans) {
    first = Math.min(first, span.start)
    last = Math.max(last, span.end)
  }
  first = Math.max(first, today - REACH.back) - 7
  last = Math.min(last, today + REACH.ahead) + 21
  const from = zoom === 'month' ? monthStart(first) : mondayOf(first)
  return { from, to: Math.max(last, from + MINIMUM[zoom] - 1) }
}

/** The stretch of calendar the workspace roadmap loads around a day, and how far one step moves it. */
export const ROADMAP: Record<Zoom, { days: number; lead: number; step: number }> = {
  day: { days: 56, lead: 7, step: 14 },
  week: { days: 182, lead: 28, step: 56 },
  month: { days: 366, lead: 62, step: 182 },
}
export function roadmapWindow(anchor: number, zoom: Zoom) {
  const { days, lead } = ROADMAP[zoom]
  const from = zoom === 'month' ? monthStart(anchor - lead) : mondayOf(anchor - lead)
  return { from, to: from + days - 1 }
}

export interface Segment {
  from: number
  days: number
  label: string
}

const format = (options: Intl.DateTimeFormatOptions) => {
  const formatters = new Map<string, Intl.DateTimeFormat>()
  return (day: number) => {
    const tag = intlLocale()
    const formatter = formatters.get(tag) ?? new Intl.DateTimeFormat(tag, { ...options, timeZone: 'UTC' })
    formatters.set(tag, formatter)
    return formatter.format(day * DAY)
  }
}
const monthAndYear = format({ month: 'long', year: 'numeric' })
const shortMonth = format({ month: 'short' })
export const shortDate = format({ day: 'numeric', month: 'short' })

/** Splits the range wherever `key` changes. */
function split(from: number, to: number, key: (day: number) => string | number, label: (day: number) => string) {
  const segments: Segment[] = []
  let current: string | number | undefined
  for (let day = from; day <= to; day++) {
    const next = key(day)
    if (next !== current) segments.push({ from: day, days: 0, label: label(day) })
    current = next
    segments.at(-1)!.days++
  }
  return segments
}

/** The two header rows. */
export function timelineHeader(from: number, to: number, zoom: Zoom) {
  const month = (day: number) => fromDay(day).slice(0, 7)
  const date = (day: number) => String(Number(fromDay(day).slice(8)))
  if (zoom === 'month')
    return {
      top: split(
        from,
        to,
        (d) => fromDay(d).slice(0, 4),
        (d) => fromDay(d).slice(0, 4),
      ),
      bottom: split(from, to, month, shortMonth),
    }
  return {
    top: split(from, to, month, monthAndYear),
    bottom: zoom === 'day' ? split(from, to, (d) => d, date) : split(from, to, mondayOf, date),
  }
}

export const isWeekend = (day: number) => weekday(day) % 6 === 0

export interface Box {
  left: number
  right: number
  middle: number
}

/** A right-angled connector from the end of the blocking task's bar to the start of the blocked one. */
export function connector(from: Box, to: Box, gap = 8) {
  const out = from.right + gap
  const into = to.left - gap
  if (into >= out) return `M${from.right} ${from.middle}H${out}V${to.middle}H${to.left}`
  // The blocked task starts before the blocking one ends: go round between the two rows.
  const between = from.middle + (to.middle > from.middle ? 1 : -1) * 17
  return `M${from.right} ${from.middle}H${out}V${between}H${into}V${to.middle}H${to.left}`
}
