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
 * 7. Available hours on a date: none on a day outside the person's working days or on a workspace holiday.
 *    Leave and unavailability can only lower the normal day. An adjustment sets the hours, up or down. Where
 *    entries overlap, the lowest result wins.
 */
import { msg, t, tp } from './i18n'
import { addDays, differenceInCalendarDays, getISODay, parseISO, startOfISOWeek } from 'date-fns'
import type { ColumnCategory, Priority } from '../constants'
import type {
  AvailabilityException,
  CapacityDefault,
  Holiday,
  Workload,
  WorkloadMember,
  WorkloadTask,
} from '../types/workload'
import { toDateKey } from './dates'

export const NEAR_CAPACITY = 0.85
/** Below this share of their available hours, someone has clear room for more. */
export const UNDER_CAPACITY = 0.5
export const MAX_PERIOD_DAYS = 184
export const MAX_DAY_COLUMNS = 31
const UPCOMING_DAYS = 7
/** Long enough to step over a weekend, short enough that overdue work does not drift away during leave. */
const OVERDUE_SEARCH_DAYS = 6
const SLACK = 0.005

export type LoadStatus = 'over' | 'near' | 'within' | 'idle'
export const LOAD_STATUS: Record<LoadStatus, string> = {
  over: msg('Over capacity'),
  near: msg('Near capacity'),
  within: msg('Within capacity'),
  idle: msg('Nothing planned'),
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

export type DayState = 'working' | 'rest' | 'holiday' | 'leave' | 'unavailable' | 'adjusted'

export interface Day {
  state: DayState
  hours: number
  /** The holiday's name, on a holiday. */
  holiday?: string
}

const STATE_OF = { leave: 'leave', unavailable: 'unavailable', adjustment: 'adjusted' } as const
const TIGHTEST_FIRST: DayState[] = ['leave', 'unavailable', 'adjusted']

/** What a given date is for one person, and how many hours it offers. */
export function dayFor(
  member: Pick<WorkloadMember, 'user_id' | 'weekly_hours' | 'working_days'>,
  fallback: CapacityDefault,
  exceptions: AvailabilityException[],
  holidays: Holiday[] = [],
) {
  const days = member.working_days ?? fallback.working_days
  const perDay = days.length ? Math.min(Number(member.weekly_hours ?? fallback.weekly_hours) / days.length, 24) : 0
  const own = exceptions.filter((e) => e.user_id === member.user_id)
  const named = new Map(holidays.map((h) => [h.day, h.name]))
  return (date: string): Day => {
    const holiday = named.get(date)
    if (holiday !== undefined) return { state: 'holiday', hours: 0, holiday }
    if (!days.includes(getISODay(parseISO(date)))) return { state: 'rest', hours: 0 }
    const hits = own
      .filter((e) => e.start_date <= date && date <= e.end_date)
      .map((e) => {
        const kind = e.kind ?? 'adjustment'
        const hours = Number(e.hours_per_day)
        // Time away never adds hours, whatever number was typed.
        return { state: STATE_OF[kind], hours: kind === 'adjustment' ? hours : Math.min(hours, perDay) }
      })
      .sort((x, y) => x.hours - y.hours || TIGHTEST_FIRST.indexOf(x.state) - TIGHTEST_FIRST.indexOf(y.state))
    return hits[0] ?? { state: 'working', hours: perDay }
  }
}

/** Hours one person is available on a given date. */
export function calendarFor(...args: Parameters<typeof dayFor>) {
  const day = dayFor(...args)
  return (date: string) => day(date).hours
}

/** An availability entry in a few words. */
export function exceptionText(e: Pick<AvailabilityException, 'kind' | 'hours_per_day'>) {
  const hours = Number(e.hours_per_day)
  if (e.kind === 'leave') return t('leave')
  if (e.kind === 'unavailable')
    return hours ? t('unavailable, {hours} a day left', { hours: hoursText(hours) }) : t('unavailable')
  return hours ? t('{hours} a day', { hours: hoursText(hours) }) : t('away')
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

/**
 * Whether someone clearly has room. Undated work counts against them, and anyone with unestimated work is left
 * out, because what is not known cannot be called free.
 */
export const isUnderAllocated = (load: { capacity: number; planned: number; undated: number; unestimated: number }) =>
  load.capacity > SLACK && !load.unestimated && load.planned + load.undated < load.capacity * UNDER_CAPACITY - SLACK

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
  const openByMember = new Map<string, WorkloadTask[]>()
  const completedByMember = new Map<string, number>()
  const loggedByMember = new Map<string, number>()
  for (const task of data.tasks) {
    if (!passes(task, filters)) continue
    if (!task.completed_at) {
      open.push(task)
      for (const id of task.assignee_ids) {
        const assigned = openByMember.get(id)
        if (assigned) assigned.push(task)
        else openByMember.set(id, [task])
      }
    } else {
      // The calendar day it was finished on, where the reader is.
      const day = toDateKey(new Date(task.completed_at))
      if (day >= from && day <= to)
        for (const id of task.assignee_ids) completedByMember.set(id, (completedByMember.get(id) ?? 0) + 1)
    }
  }
  for (const row of data.time)
    if (passes(row, filters)) loggedByMember.set(row.user_id, (loggedByMember.get(row.user_id) ?? 0) + row.seconds)

  const members: MemberLoad[] = []
  const slotForDay = new Map<string, number>()
  columns.forEach((column, i) => {
    for (const day of dates(column.from, column.to)) slotForDay.set(day, i)
  })
  for (const member of data.members) {
    if (filters.member && member.user_id !== filters.member) continue
    const available = calendarFor(member, data.default, data.exceptions, data.holidays)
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
      completed: completedByMember.get(member.user_id) ?? 0,
      overdue: 0,
      upcoming: 0,
      estimated: 0,
      remaining: 0,
      planned: 0,
      undated: 0,
      outside: 0,
      tracked: (loggedByMember.get(member.user_id) ?? 0) / 3600,
      unestimated: 0,
      overEstimate: 0,
    }
    for (const task of openByMember.get(member.user_id) ?? []) {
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
            const slot = slotForDay.get(day)
            if (slot !== undefined) slots[slot]!.planned += hours
          }
        load.planned += item.planned
      }
      load.items.push(item)
    }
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
  // Each task once, whoever and however many it is assigned to.
  const relevant = filters.member ? (openByMember.get(filters.member) ?? []) : open
  const estimated = relevant.filter((t) => t.estimate_hours !== null)
  const effort = {
    /** Whole estimates and all time logged on open tasks that have one. Not limited to the period. */
    estimated: estimated.reduce((sum, t) => sum + Number(t.estimate_hours), 0),
    logged: estimated.reduce((sum, t) => sum + t.tracked_seconds / 3600, 0),
    past: estimated.filter((t) => t.tracked_seconds / 3600 > Number(t.estimate_hours)).length,
    tasks: estimated.length,
  }
  return { columns, members, unassigned, unestimated: relevant.filter((t) => t.estimate_hours === null), effort }
}

const SEVERITY: Record<LoadStatus, number> = { over: 0, near: 1, within: 2, idle: 3 }
/** Whoever needs attention comes first; otherwise the order given is kept. */
export const byPressure = (members: MemberLoad[]) =>
  [...members].sort((a, b) => SEVERITY[a.status] - SEVERITY[b.status])

/** One decimal at most. Something small is never shown as nothing. */
export function hoursText(hours: number) {
  if (Math.abs(hours) < SLACK) return t('{count}h', { count: 0 })
  if (hours > 0 && hours < 0.05) return t('<{count}h', { count: 0.1 })
  return t('{count}h', { count: Math.round(hours * 10) / 10 })
}

/** Plain sentences saying why someone is over, or nearly. */
export function daysOver(load: MemberLoad, mode: 'day' | 'week') {
  const count = load.buckets.filter((b) => b.status === 'over').length
  const text =
    mode === 'day'
      ? tp(count, '{count} day over', '{count} days over')
      : tp(count, '{count} week over', '{count} weeks over')
  return { count, text }
}

export function loadReasons(load: MemberLoad, project: boolean, mode: 'day' | 'week' = 'day') {
  const reasons: string[] = []
  if (load.status === 'over')
    reasons.push(
      t('{planned} is planned against {capacity} available.', {
        planned: hoursText(load.planned),
        capacity: hoursText(load.capacity),
      }),
    )
  if (load.capacity <= SLACK && load.planned > SLACK)
    reasons.push(
      project && load.member.allocation === 0
        ? t('None of their time is allocated to this project.')
        : t('They have no available time in this period.'),
    )
  const late = load.items.filter((i) => i.overdue && i.planned > SLACK)
  if (late.length)
    reasons.push(
      t('{hours} is overdue work, counted as due now.', { hours: hoursText(late.reduce((s, i) => s + i.planned, 0)) }),
    )
  const over = daysOver(load, mode).count
  if (over && load.buckets.length > 1)
    reasons.push(
      mode === 'day'
        ? tp(over, '{count} of {total} days is over capacity.', '{count} of {total} days are over capacity.', {
            total: load.buckets.length,
          })
        : tp(over, '{count} of {total} weeks is over capacity.', '{count} of {total} weeks are over capacity.', {
            total: load.buckets.length,
          }),
    )
  if (project && load.member.allocation !== null && load.member.allocation < 100)
    reasons.push(t('Only {percent}% of their time is allocated to this project.', { percent: load.member.allocation }))
  if (load.unestimated)
    reasons.push(
      tp(
        load.unestimated,
        '{count} open task has no estimate and is not in these hours.',
        '{count} open tasks have no estimate and are not in these hours.',
      ),
    )
  return reasons
}
