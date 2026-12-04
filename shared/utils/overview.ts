import { differenceInCalendarDays, parseISO } from 'date-fns'
import type { Sprint, TaskCard } from '../types/models'
import { dueState } from './dates'
import { doneShare } from './tasks'

export const UPCOMING_DAYS = 7

export interface ProjectTotals {
  total: number
  completed: number
  /** Not yet completed. */
  active: number
  /** Open tasks whose due date has passed. */
  overdue: number
  /** Open tasks due today or within the next week. */
  upcoming: number
  percent: number | null
  /** Sum of the estimates that exist. Tasks without one are counted below, not treated as zero. */
  estimatedHours: number
  estimated: number
  openWithoutEstimate: number
}

/** Counted in one pass from the tasks on the board. Archived tasks are left out. */
export function projectTotals(tasks: TaskCard[], now = new Date()): ProjectTotals {
  const t = { total: 0, completed: 0, active: 0, overdue: 0, upcoming: 0, estimated: 0, openWithoutEstimate: 0 }
  let hours = 0
  for (const task of tasks) {
    if (task.archived_at) continue
    t.total += 1
    if (task.estimate_hours !== null) {
      t.estimated += 1
      hours += Number(task.estimate_hours)
    }
    if (task.completed_at) {
      t.completed += 1
      continue
    }
    t.active += 1
    if (task.estimate_hours === null) t.openWithoutEstimate += 1
    const due = dueState(task, now)
    if (due === 'overdue') t.overdue += 1
    else if (
      due === 'today' ||
      (due === 'upcoming' && differenceInCalendarDays(parseISO(task.due_date!), now) <= UPCOMING_DAYS)
    )
      t.upcoming += 1
  }
  // Estimates have at most two decimals; adding floats must not invent more.
  return { ...t, estimatedHours: Math.round(hours * 100) / 100, percent: doneShare(t.completed, t.total) }
}

/** Open tasks that are late, and those coming due within the week, soonest first. */
export function attention<T extends TaskCard>(tasks: T[], now = new Date()) {
  const overdue: T[] = []
  const upcoming: T[] = []
  for (const task of tasks) {
    if (task.archived_at || task.completed_at || !task.due_date) continue
    const days = differenceInCalendarDays(parseISO(task.due_date), now)
    if (days < 0) overdue.push(task)
    else if (days <= UPCOMING_DAYS) upcoming.push(task)
  }
  const soonest = (a: T, b: T) => a.due_date!.localeCompare(b.due_date!) || a.number - b.number
  return { overdue: overdue.sort(soonest), upcoming: upcoming.sort(soonest) }
}

export function sprintProgress(tasks: TaskCard[], sprint: Pick<Sprint, 'id'>) {
  const own = tasks.filter((t) => t.sprint_id === sprint.id && !t.archived_at)
  const completed = own.filter((t) => t.completed_at).length
  return { total: own.length, completed, percent: doneShare(completed, own.length) }
}
