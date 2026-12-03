import { differenceInCalendarDays, format, parseISO } from 'date-fns'

export type DateStyle = 'medium' | 'dmy' | 'mdy' | 'iso'
const PATTERNS: Record<DateStyle, string> = {
  medium: 'd MMM yyyy',
  dmy: 'dd/MM/yyyy',
  mdy: 'MM/dd/yyyy',
  iso: 'yyyy-MM-dd',
}

export const toDateKey = (date: Date) => format(date, 'yyyy-MM-dd')

export function formatDate(value: string | null | undefined, style: DateStyle = 'medium') {
  return value ? format(parseISO(value), PATTERNS[style]) : ''
}

export function formatDateTime(value: string, style: DateStyle = 'medium', clock: '12h' | '24h' = '24h') {
  return format(parseISO(value), `${PATTERNS[style]}, ${clock === '12h' ? 'h:mm a' : 'HH:mm'}`)
}

/** Short, relative wording for deadlines: "Today", "Tomorrow", "3d late", "12 Mar". */
export function dueLabel(due: string, now = new Date()) {
  const days = differenceInCalendarDays(parseISO(due), now)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days < 0) return `${-days}d late`
  return format(parseISO(due), days < 300 ? 'd MMM' : 'd MMM yyyy')
}

export type DueState = 'overdue' | 'today' | 'upcoming' | 'none' | 'completed'

export function dueState(task: { due_date: string | null; completed_at: string | null }, now = new Date()): DueState {
  if (task.completed_at) return 'completed'
  if (!task.due_date) return 'none'
  const days = differenceInCalendarDays(parseISO(task.due_date), now)
  return days < 0 ? 'overdue' : days === 0 ? 'today' : 'upcoming'
}

export const DUE_GROUPS: { state: DueState; label: string }[] = [
  { state: 'overdue', label: 'Overdue' },
  { state: 'today', label: 'Today' },
  { state: 'upcoming', label: 'Upcoming' },
  { state: 'none', label: 'No deadline' },
  { state: 'completed', label: 'Completed' },
]

export function groupByDue<T extends { due_date: string | null; completed_at: string | null }>(
  tasks: T[],
  now = new Date(),
) {
  return DUE_GROUPS.map((group) => ({ ...group, tasks: tasks.filter((task) => dueState(task, now) === group.state) }))
}
