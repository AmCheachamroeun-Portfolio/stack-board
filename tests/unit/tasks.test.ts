import { describe, expect, it } from 'vitest'
import type { TaskCard } from '#shared/types/models'
import {
  countFilters,
  emptyFilters,
  filterTasks,
  groupTasks,
  percent,
  sortTasks,
  suggestProjectKey,
  taskKey,
  subtaskProgress,
} from '#shared/utils/tasks'

const card = (over: Partial<TaskCard>): TaskCard => ({
  id: 'id',
  project_id: 'p',
  number: 1,
  title: 'Task',
  column_id: 'todo',
  position: 1024,
  priority: 'none',
  type: 'task',
  reporter_id: null,
  start_date: null,
  due_date: null,
  estimate_hours: null,
  story_points: null,
  sprint_id: null,
  parent_task_id: null,
  completed_at: null,
  archived_at: null,
  version: 1,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  assignee_ids: [],
  label_ids: [],
  checklist_total: 0,
  checklist_done: 0,
  comment_count: 0,
  attachment_count: 0,
  blocked_by: 0,
  ...over,
})

describe('keys', () => {
  it('pads task numbers without truncating large ones', () => {
    expect(taskKey('FIELD', 7)).toBe('FIELD-007')
    expect(taskKey('FIELD', 12345)).toBe('FIELD-12345')
  })
  it('suggests a key that satisfies the database rule', () => {
    expect(suggestProjectKey('Field Notes App')).toBe('FNA')
    expect(suggestProjectKey('Website')).toBe('WEBS')
    expect(suggestProjectKey('2027 roadmap plan')).toBe('RP')
    expect(suggestProjectKey('ក')).toBe('')
  })
})

describe('filtering', () => {
  const tasks = [
    card({ id: '1', number: 1, title: 'Fix crash', priority: 'urgent', assignee_ids: ['u1'] }),
    card({ id: '2', number: 2, title: 'Write docs', sprint_id: 's1', completed_at: '2026-12-02' }),
  ]
  const run = (patch: Partial<ReturnType<typeof emptyFilters>>) =>
    filterTasks(tasks, { ...emptyFilters(), ...patch }, 'ABC').map((t) => t.id)

  it('matches titles and task keys', () => {
    expect(run({ text: 'CRASH' })).toEqual(['1'])
    expect(run({ text: 'abc-002' })).toEqual(['2'])
  })
  it('combines facets', () => {
    expect(run({ assignees: ['unassigned'] })).toEqual(['2'])
    expect(run({ priorities: ['urgent'], hideCompleted: true })).toEqual(['1'])
    expect(run({ sprint: 'backlog' })).toEqual(['1'])
  })
  it('counts active facets but not free text', () => {
    expect(countFilters({ ...emptyFilters(), text: 'x', priorities: ['low'], hideCompleted: true })).toBe(2)
  })
})

describe('sorting and grouping', () => {
  const tasks = [
    card({ id: 'a', priority: 'low', position: 1, due_date: null }),
    card({ id: 'b', priority: 'urgent', position: 2, due_date: '2026-12-05' }),
  ]
  it('sorts without mutating the input', () => {
    expect(sortTasks(tasks, 'priority').map((t) => t.id)).toEqual(['b', 'a'])
    expect(sortTasks(tasks, 'due').map((t) => t.id)).toEqual(['b', 'a'])
    expect(tasks.map((t) => t.id)).toEqual(['a', 'b'])
  })
  it('lists unassigned work as its own group', () => {
    const groups = groupTasks(tasks, 'assignee', { columns: [], members: [] })
    expect(groups.map((g) => [g.label, g.tasks.length])).toEqual([['Unassigned', 2]])
  })
  it('reports zero percent for an empty set', () => {
    expect(percent(0, 0)).toBe(0)
    expect(percent(1, 3)).toBe(33)
  })
})

describe('subtaskProgress', () => {
  it('counts finished subtasks per parent', () => {
    const rows = [
      { id: 'p', parent_task_id: null, completed_at: null },
      { id: 'a', parent_task_id: 'p', completed_at: '2026-01-01' },
      { id: 'b', parent_task_id: 'p', completed_at: null },
    ] as Parameters<typeof subtaskProgress>[0]
    expect(subtaskProgress(rows).get('p')).toEqual({ done: 1, total: 2 })
    expect(subtaskProgress(rows).has('a')).toBe(false)
  })
})
