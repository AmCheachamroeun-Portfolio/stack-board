import { PRIORITIES, TASK_TYPES, type Priority } from '../constants'
import type { Board, Milestone, TaskCard } from '../types/models'
import { DUE_GROUPS, dueState } from './dates'
import { byPosition } from './ordering'

export const taskKey = (projectKey: string, number: number) => `${projectKey}-${String(number).padStart(3, '0')}`

export function suggestProjectKey(name: string) {
  const words = name
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
  const raw = words.length > 1 ? words.map((word) => word[0]).join('') : (words[0] ?? '').slice(0, 4)
  const key = raw.replace(/^[0-9]+/, '').slice(0, 8)
  return key.length >= 2 ? key : ''
}

export const percent = (done: number, total: number) => (total > 0 ? Math.round((done / total) * 100) : 0)

export const priorityRank = (priority: Priority) => PRIORITIES.find((item) => item.value === priority)?.rank ?? 0

export interface TaskFilters {
  text: string
  assignees: string[]
  priorities: Priority[]
  types: string[]
  labels: string[]
  sprint: string | null
  /** A milestone id, or 'none' for tasks under no milestone. */
  milestone: string | null
  hideCompleted: boolean
}

export const emptyFilters = (): TaskFilters => ({
  text: '',
  assignees: [],
  priorities: [],
  types: [],
  labels: [],
  sprint: null,
  milestone: null,
  hideCompleted: false,
})

export const countFilters = (f: TaskFilters) =>
  f.assignees.length +
  f.priorities.length +
  f.types.length +
  f.labels.length +
  (f.sprint ? 1 : 0) +
  (f.milestone ? 1 : 0) +
  (f.hideCompleted ? 1 : 0)

export function filterTasks(tasks: TaskCard[], filters: TaskFilters, projectKey: string) {
  const text = filters.text.trim().toLowerCase()
  return tasks.filter(
    (task) =>
      (!text ||
        task.title.toLowerCase().includes(text) ||
        taskKey(projectKey, task.number).toLowerCase().includes(text)) &&
      (!filters.assignees.length ||
        filters.assignees.some((id) =>
          id === 'unassigned' ? !task.assignee_ids.length : task.assignee_ids.includes(id),
        )) &&
      (!filters.priorities.length || filters.priorities.includes(task.priority)) &&
      (!filters.types.length || filters.types.includes(task.type)) &&
      (!filters.labels.length || filters.labels.some((id) => task.label_ids.includes(id))) &&
      (!filters.sprint || (filters.sprint === 'backlog' ? !task.sprint_id : task.sprint_id === filters.sprint)) &&
      (!filters.milestone ||
        (filters.milestone === 'none' ? !task.milestone_id : task.milestone_id === filters.milestone)) &&
      (!filters.hideCompleted || !task.completed_at),
  )
}

export type SortKey = 'manual' | 'priority' | 'due' | 'created' | 'title' | 'milestone'
export type GroupKey = 'status' | 'priority' | 'assignee' | 'type' | 'due' | 'milestone' | 'none'

/** Nearest target date first, undated after them, then by name. */
export const byTargetDate = (list: Milestone[]) =>
  [...list].sort(
    (a, b) => (a.target_date ?? '9999').localeCompare(b.target_date ?? '9999') || a.name.localeCompare(b.name),
  )

/** Where each milestone comes in that order. Tasks under none come last. */
export function milestoneRank(list: Milestone[]) {
  const rank = new Map(byTargetDate(list).map((m, index) => [m.id, index]))
  return (task: Pick<TaskCard, 'milestone_id'>) => rank.get(task.milestone_id ?? '') ?? list.length
}

export function sortTasks(tasks: TaskCard[], sort: SortKey, milestones: Milestone[] = []) {
  const rank = milestoneRank(milestones)
  const compare: Record<SortKey, (a: TaskCard, b: TaskCard) => number> = {
    manual: byPosition,
    priority: (a, b) => priorityRank(b.priority) - priorityRank(a.priority) || byPosition(a, b),
    due: (a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || byPosition(a, b),
    created: (a, b) => b.created_at.localeCompare(a.created_at),
    title: (a, b) => a.title.localeCompare(b.title),
    milestone: (a, b) => rank(a) - rank(b) || byPosition(a, b),
  }
  return [...tasks].sort(compare[sort])
}

export interface TaskGroup {
  id: string
  label: string
  tasks: TaskCard[]
}

export function groupTasks(
  tasks: TaskCard[],
  key: GroupKey,
  board: Pick<Board, 'columns' | 'members' | 'milestones'>,
): TaskGroup[] {
  const make = (id: string, label: string, match: (task: TaskCard) => boolean) => ({
    id,
    label,
    tasks: tasks.filter(match),
  })
  switch (key) {
    case 'status':
      return board.columns.map((c) => make(c.id, c.name, (t) => t.column_id === c.id))
    case 'priority':
      return PRIORITIES.map((p) => make(p.value, p.label, (t) => t.priority === p.value))
    case 'type':
      return TASK_TYPES.map((x) => make(x.value, x.label, (t) => t.type === x.value))
    case 'assignee':
      return [
        ...board.members.map((m) => make(m.user_id, m.full_name, (t) => t.assignee_ids.includes(m.user_id))),
        make('unassigned', 'Unassigned', (t) => !t.assignee_ids.length),
      ]
    case 'milestone':
      return [
        ...byTargetDate(board.milestones ?? [])
          // An archived milestone is listed only while tasks are still under it.
          .filter((m) => !m.archived_at || tasks.some((t) => t.milestone_id === m.id))
          .map((m) => make(m.id, m.name, (t) => t.milestone_id === m.id)),
        make('none', 'No milestone', (t) => !t.milestone_id),
      ]
    case 'due':
      return DUE_GROUPS.map((g) => make(g.state, g.label, (t) => dueState(t) === g.state))
    default:
      return [{ id: 'all', label: 'All tasks', tasks }]
  }
}

/** Done and total subtasks for every task that has any, in one pass over the board. */
/** Share of a set that is done. Null for an empty set; 100 only ever means every one of them. */
export const doneShare = (done: number, total: number) =>
  total ? Math.min(percent(done, total), done < total ? 99 : 100) : null

export function subtaskProgress(tasks: TaskCard[]) {
  const progress = new Map<string, { done: number; total: number }>()
  for (const task of tasks) {
    if (!task.parent_task_id) continue
    const entry = progress.get(task.parent_task_id) ?? { done: 0, total: 0 }
    entry.total += 1
    if (task.completed_at) entry.done += 1
    progress.set(task.parent_task_id, entry)
  }
  return progress
}
