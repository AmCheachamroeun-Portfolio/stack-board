import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import type { BurndownPoint } from '../types/models'

/**
 * Lines up recorded history with the sprint calendar. Days that have not happened yet stay empty:
 * the chart never extrapolates what the team will do.
 */
export function burndownSeries(history: BurndownPoint[], endDate: string | null) {
  if (!history.length) return null
  const usePoints = history.some((p) => p.scope_points > 0)
  const first = parseISO(history[0]!.day)
  const last = parseISO(history.at(-1)!.day)
  const end = endDate && parseISO(endDate) > last ? parseISO(endDate) : last
  const length = differenceInCalendarDays(end, first) + 1
  const days = Array.from({ length }, (_, i) => format(addDays(first, i), 'yyyy-MM-dd'))
  const byDate = new Map(history.map((point) => [point.day, point]))
  const remaining = days.map((day) => {
    const point = byDate.get(day)
    return point ? (usePoints ? point.remaining_points : point.remaining_count) : null
  })
  const scope = days.map((day) => {
    const point = byDate.get(day)
    return point ? (usePoints ? point.scope_points : (point.scope_count ?? null)) : null
  })
  const completed = scope.map((total, i) => {
    const left = remaining[i]
    return total === null || left == null ? null : total - left
  })
  const start = remaining[0] ?? 0
  const planned = endDate ? Math.max(differenceInCalendarDays(parseISO(endDate), first), 1) : Math.max(length - 1, 1)
  const ideal = days.map((_, i) => Math.round(Math.max(start * (1 - i / planned), 0) * 10) / 10)
  return {
    unit: usePoints ? 'points' : 'tasks',
    labels: days.map((d) => format(parseISO(d), 'd MMM')),
    remaining,
    ideal,
    scope,
    completed,
  }
}
