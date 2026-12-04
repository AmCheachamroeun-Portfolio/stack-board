/**
 * Capacity planning, worked out from tasks, time entries and capacity settings. The rules:
 *
 * 1. Planning looks forward. Capacity and remaining work are counted from today to the end of the period.
 * 2. A task's remaining effort is its estimate less all time logged on it, never below zero.
 * 3. That effort is split equally between the assignees, so a shared task is counted once in total.
 * 4. Each share is spread evenly over the person's available days from today (or the start date, if later)
 *    to the due date. If none of those days is available, it all goes on the due date. Overdue work goes on
 *    the first available day within a week from today; if there is none, on today. Either way, work that
 *    cannot be done in time shows as over capacity instead of drifting out of sight.
 * 5. Work without a due date cannot be placed on a day and is listed separately.
 * 6. A task without an estimate is never counted as zero hours of work: it is counted as unestimated.
 */
import { addDays, differenceInCalendarDays, getISODay, parseISO, startOfISOWeek } from 'date-fns'
import type { ColumnCategory, Priority } from '../constants'
import type { AvailabilityException, CapacityDefault, Workload, WorkloadMember, WorkloadTask } from '../types/workload'
import { toDateKey } from './dates'

export const NEAR_CAPACITY = 0.85
export const MAX_PERIOD_DAYS = 184
export const MAX_DAY_COLUMNS = 31
const UPCOMING_DAYS = 7
/** Long enough to step over a weekend, short enough that overdue work does not drift away during leave. */
const OVERDUE_SEARCH_DAYS = 6
const SLACK = 0.005

export type LoadStatus = 'over' | 'near' | 'within' | 'idle'
export const LOAD_STATUS: Record<LoadStatus, string> = {
  over: 'Over capacity',
  near: 'Near capacity',
  within: 'Within capacity',
  idle: 'Nothing planned',
}

export interface WorkloadFilters {
  member: string | null
  category: ColumnCategory | null
  priority: Priority | null
  /** A milestone id, or `none` for tasks outside every milestone. */
  milestone: string | null
}
export const noFilters = (): WorkloadFilters => ({ member: null, category: null, priority: null, milestone: null })

const shift = (date: string, days: number) => toDateKey(addDays(parseISO(date), days))
export const daysBetween = (from: string, to: string) => differenceInCalendarDays(parseISO(to), parseISO(from))

function* dates(from: string, to: string) {
  for (let d = parseISO(from), key = from; key <= to; d = addDays(d, 1), key = toDateKey(d)) yield key
}

/** Hours one person is available on a given date. */
export function calendarFor(
  member: Pick<WorkloadMember, 'user_id' | 'weekly_hours' | 'working_days'>,
  fallback: CapacityDefault,
  exceptions: AvailabilityException[],
) {
  const days = member.working_days ?? fallback.working_days
  const perDay = days.length ? Math.min(Number(member.weekly_hours ?? fallback.weekly_hours) / days.length, 24) : 0
  const own = exceptions.filter((e) => e.user_id === member.user_id)
  return (date: string) => {
    if (!days.includes(getISODay(parseISO(date)))) return 0
    // Where two exceptions overlap, the tighter one wins.
    const hits = own.filter((e) => e.start_date <= date && date <= e.end_date)
    return hits.length ? Math.min(...hits.map((e) => Number(e.hours_per_day))) : perDay
  }
}

export function remainingHours(task: Pick<WorkloadTask, 'estimate_hours' | 'tracked_seconds'>) {
  return task.estimate_hours === null ? null : Math.max(Number(task.estimate_hours) - task.tracked_seconds / 3600, 0)
}

/** Which days a share of effort falls on. Null when the task has no due date. */
export function placeEffort(
  task: Pick<WorkloadTask, 'start_date' | 'due_date'>,
  hours: number,
  available: (date: string) => number,
  today: string,
): [string, number][] | null {
  if (!task.due_date) return null
  if (hours <= 0) return []
  const due = task.due_date
  if (due < today) {
    for (const day of dates(today, shift(today, OVERDUE_SEARCH_DAYS))) if (available(day) > 0) return [[day, hours]]
    return [[today, hours]]
  }
  let start = task.start_date && task.start_date > today ? task.start_date : today
  if (start > due) start = due
  const days: string[] = []
  for (const day of dates(start, due)) if (available(day) > 0) days.push(day)
  if (!days.length) return [[due, hours]]
  return days.map((day) => [day, hours / days.length])
}

export interface Bucket {
  key: string
  from: string
  to: string
}

/** The columns of the period, starting no earlier than today. */
export function buckets(from: string, to: string, mode: 'day' | 'week', today: string): Bucket[] {
  const start = from > today ? from : today
  const result: Bucket[] = []
  if (start > to) return result
  for (const day of dates(start, to)) {
    const key = mode === 'day' ? day : toDateKey(startOfISOWeek(parseISO(day)))
    const last = result.at(-1)
    if (last?.key === key) last.to = day
    else result.push({ key, from: day, to: day })
  }
  return result
}

export function loadStatus(planned: number, capacity: number): LoadStatus {
  if (planned > capacity + SLACK) return 'over'
  if (planned <= SLACK) return 'idle'
  return planned >= capacity * NEAR_CAPACITY - SLACK ? 'near' : 'within'
}

export interface LoadItem {
  task: WorkloadTask
  assignees: number
  /** This person's share. Null when the task has no estimate. */
  estimate: number | null
  remaining: number | null
  /** Hours that fall inside the period. */
  planned: number
  overdue: boolean
  /** Logged time has passed the estimate while the task is still open. */
  overEstimate: boolean
}

export interface MemberLoad {
  member: WorkloadMember
  items: LoadItem[]
  open: number
  inProgress: number
  completed: number
  overdue: number
  upcoming: number
  estimated: number
  remaining: number
  planned: number
  /** Remaining effort on tasks with no due date. */
  undated: number
  /** Remaining effort placed before or after the period. */
  outside: number
  tracked: number
  unestimated: number
  overEstimate: number
  capacity: number
  status: LoadStatus
  buckets: (Bucket & { capacity: number; planned: number; status: LoadStatus })[]
}

export interface UnassignedLoad {
  tasks: WorkloadTask[]
  remaining: number
  unestimated: number
  overdue: number
}

export interface WorkloadOptions {
  from: string
  to: string
  today: string
  mode: 'day' | 'week'
  /** Set when one project is in view; its allocations then limit capacity. */
  project: boolean
  filters: WorkloadFilters
}

type Filterable = Pick<WorkloadTask, 'category' | 'priority' | 'milestone_id'>
const passes = (t: Filterable, f: WorkloadFilters) =>
  (!f.category || t.category === f.category) &&
  (!f.priority || t.priority === f.priority) &&
  (!f.milestone || (f.milestone === 'none' ? !t.milestone_id : t.milestone_id === f.milestone))

export function buildWorkload(data: Workload, options: WorkloadOptions) {
  const { from, to, today, mode, project, filters } = options
  const columns = buckets(from, to, mode, today)
  const start = from > today ? from : today
  const soon = shift(today, UPCOMING_DAYS)
  const open: WorkloadTask[] = []
  const done: WorkloadTask[] = []
  for (const task of data.tasks) {
    if (!passes(task, filters)) continue
    if (!task.completed_at) open.push(task)
    else {
      // The calendar day it was finished on, where the reader is.
      const day = toDateKey(new Date(task.completed_at))
      if (day >= from && day <= to) done.push(task)
    }
  }

  const members: MemberLoad[] = []
  for (const member of data.members) {
    if (filters.member && member.user_id !== filters.member) continue
    const available = calendarFor(member, data.default, data.exceptions)
    const share = project && member.allocation !== null ? member.allocation / 100 : 1
    const slots = columns.map((c) => {
      let capacity = 0
      for (const day of dates(c.from, c.to)) capacity += available(day) * share
      return { ...c, capacity, planned: 0 }
    })
    const load = {
      member,
      items: [] as LoadItem[],
      open: 0,
      inProgress: 0,
      completed: done.filter((t) => t.assignee_ids.includes(member.user_id)).length,
      overdue: 0,
      upcoming: 0,
      estimated: 0,
      remaining: 0,
      planned: 0,
      undated: 0,
      outside: 0,
      tracked: 0,
      unestimated: 0,
      overEstimate: 0,
    }
    for (const task of open) {
      if (!task.assignee_ids.includes(member.user_id)) continue
      const assignees = task.assignee_ids.length
      const left = remainingHours(task)
      const item: LoadItem = {
        task,
        assignees,
        estimate: task.estimate_hours === null ? null : Number(task.estimate_hours) / assignees,
        remaining: left === null ? null : left / assignees,
        planned: 0,
        overdue: !!task.due_date && task.due_date < today,
        overEstimate: task.estimate_hours !== null && task.tracked_seconds / 3600 > Number(task.estimate_hours),
      }
      load.open += 1
      if (task.category === 'started') load.inProgress += 1
      if (item.overdue) load.overdue += 1
      else if (task.due_date && task.due_date <= soon) load.upcoming += 1
      if (item.overEstimate) load.overEstimate += 1
      if (item.remaining === null) load.unestimated += 1
      else {
        load.estimated += item.estimate!
        load.remaining += item.remaining
        const placed = placeEffort(task, item.remaining, available, today)
        if (placed === null) load.undated += item.remaining
        else
          for (const [day, hours] of placed) {
            if (day < start || day > to) {
              load.outside += hours
              continue
            }
            item.planned += hours
            slots.find((s) => day >= s.from && day <= s.to)!.planned += hours
          }
        load.planned += item.planned
      }
      load.items.push(item)
    }
    for (const row of data.time)
      if (row.user_id === member.user_id && passes(row, filters)) load.tracked += row.seconds / 3600

    // A viewer with nothing assigned and nothing logged is not part of the plan.
    if (member.role === 'viewer' && !load.items.length && !load.completed && !load.tracked) continue
    load.items.sort(
      (a, b) =>
        b.planned - a.planned ||
        (a.task.due_date ?? '9999').localeCompare(b.task.due_date ?? '9999') ||
        a.task.number - b.task.number,
    )
    const capacity = slots.reduce((sum, s) => sum + s.capacity, 0)
    members.push({
      ...load,
      capacity,
      status: loadStatus(load.planned, capacity),
      buckets: slots.map((s) => ({ ...s, status: loadStatus(s.planned, s.capacity) })),
    })
  }

  const loose = filters.member ? [] : open.filter((t) => !t.assignee_ids.length)
  const unassigned: UnassignedLoad = {
    tasks: loose,
    remaining: loose.reduce((sum, t) => sum + (remainingHours(t) ?? 0), 0),
    unestimated: loose.filter((t) => t.estimate_hours === null).length,
    overdue: loose.filter((t) => t.due_date && t.due_date < today).length,
  }
  return { columns, members, unassigned }
}

/** One decimal at most. Something small is never shown as nothing. */
export function hoursText(hours: number) {
  if (Math.abs(hours) < SLACK) return '0h'
  if (hours > 0 && hours < 0.05) return '<0.1h'
  return `${Math.round(hours * 10) / 10}h`
}

/** Plain sentences saying why someone is over, or nearly. */
export function daysOver(load: MemberLoad, mode: 'day' | 'week') {
  const count = load.buckets.filter((b) => b.status === 'over').length
  return { count, text: `${count} ${mode}${count === 1 ? '' : 's'} over` }
}

export function loadReasons(load: MemberLoad, project: boolean, mode: 'day' | 'week' = 'day') {
  const reasons: string[] = []
  if (load.status === 'over')
    reasons.push(`${hoursText(load.planned)} is planned against ${hoursText(load.capacity)} available.`)
  if (load.capacity <= SLACK && load.planned > SLACK)
    reasons.push(
      project && load.member.allocation === 0
        ? 'None of their time is allocated to this project.'
        : 'They have no available time in this period.',
    )
  const late = load.items.filter((i) => i.overdue && i.planned > SLACK)
  if (late.length)
    reasons.push(`${hoursText(late.reduce((s, i) => s + i.planned, 0))} is overdue work, counted as due now.`)
  const over = daysOver(load, mode).count
  if (over && load.buckets.length > 1)
    reasons.push(`${over} of ${load.buckets.length} ${mode}s ${over === 1 ? 'is' : 'are'} over capacity.`)
  if (project && load.member.allocation !== null && load.member.allocation < 100)
    reasons.push(`Only ${load.member.allocation}% of their time is allocated to this project.`)
  if (load.unestimated)
    reasons.push(
      `${load.unestimated} open ${load.unestimated === 1 ? 'task has' : 'tasks have'} no estimate and ${load.unestimated === 1 ? 'is' : 'are'} not in these hours.`,
    )
  return reasons
}
