import { describe, expect, it } from 'vitest'
import type { Milestone, TaskCard } from '../../shared/types/models'
import {
  clusterMarkers,
  datedMilestones,
  milestoneProgress,
  milestoneState,
  NO_TASKS,
  progressText,
  sortMilestones,
} from '../../shared/utils/milestones'
import { countFilters, emptyFilters, filterTasks } from '../../shared/utils/tasks'
import { readView } from '../../shared/utils/views'
import { milestoneSchema } from '../../shared/schemas'

const now = new Date(2026, 11, 4, 9)
const milestone = (id: string, patch: Partial<Milestone> = {}): Milestone => ({
  id,
  project_id: 'p',
  name: id,
  description: '',
  target_date: null,
  owner_id: null,
  completed_at: null,
  archived_at: null,
  created_by: null,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  ...patch,
})
const task = (id: string, patch: Partial<TaskCard> = {}) =>
  ({
    id,
    number: 1,
    title: id,
    assignee_ids: [],
    label_ids: [],
    priority: 'none',
    type: 'task',
    due_date: null,
    completed_at: null,
    sprint_id: null,
    milestone_id: null,
    ...patch,
  }) as unknown as TaskCard

describe('milestone progress', () => {
  it('is counted from the tasks under each milestone', () => {
    const progress = milestoneProgress(
      [
        task('a', { milestone_id: 'm', completed_at: '2026-12-01T00:00:00Z', due_date: '2026-11-01' }),
        task('b', { milestone_id: 'm', due_date: '2026-12-03' }),
        task('c', { milestone_id: 'm', due_date: '2026-12-04' }),
        task('d', { milestone_id: 'other' }),
        task('e'),
      ],
      now,
    )
    expect(progress.get('m')).toEqual({ total: 3, completed: 1, remaining: 2, overdue: 1, percent: 33 })
    expect(progress.size).toBe(2)
  })

  it('never claims 100% while something is open', () => {
    const tasks = Array.from({ length: 200 }, (_, i) =>
      task(`t${i}`, { milestone_id: 'm', completed_at: i ? '2026-12-01T00:00:00Z' : null }),
    )
    expect(milestoneProgress(tasks, now).get('m')?.percent).toBe(99)
  })

  it('has no percentage without tasks', () => {
    expect(milestoneProgress([task('a')], now).size).toBe(0)
    expect(NO_TASKS.percent).toBeNull()
    expect(progressText(NO_TASKS)).toBe('No tasks yet')
    expect(progressText({ total: 1, completed: 0, remaining: 1, overdue: 1, percent: 0 })).toBe(
      '0 of 1 task done, 1 overdue',
    )
  })
})

describe('milestone state and order', () => {
  it('is late only after the target date has passed and nobody has completed it', () => {
    expect(milestoneState(milestone('a', { target_date: '2026-12-04' }), now)).toBe('open')
    expect(milestoneState(milestone('a', { target_date: '2026-12-03' }), now)).toBe('late')
    expect(milestoneState(milestone('a', { target_date: '2026-12-03', completed_at: 'x' }), now)).toBe('completed')
    expect(milestoneState(milestone('a'), now)).toBe('undated')
    expect(milestoneState(milestone('a', { completed_at: 'x', archived_at: 'x' }), now)).toBe('archived')
  })

  it('lists unfinished work first, nearest target first', () => {
    const order = sortMilestones([
      milestone('archived', { archived_at: 'x', target_date: '2026-01-01' }),
      milestone('done-early', { completed_at: '2026-11-01' }),
      milestone('undated'),
      milestone('done-late', { completed_at: '2026-11-20' }),
      milestone('soon', { target_date: '2026-12-10' }),
      milestone('overdue', { target_date: '2026-11-10' }),
    ]).map((m) => m.id)
    expect(order).toEqual(['overdue', 'soon', 'undated', 'done-late', 'done-early', 'archived'])
  })

  it('marks only dated milestones that are not archived, honouring the filter', () => {
    const list = [
      milestone('b', { target_date: '2026-12-20' }),
      milestone('a', { target_date: '2026-12-10' }),
      milestone('undated'),
      milestone('gone', { target_date: '2026-12-11', archived_at: 'x' }),
    ]
    expect(datedMilestones(list).map((m) => m.id)).toEqual(['a', 'b'])
    expect(datedMilestones(list, 'b').map((m) => m.id)).toEqual(['b'])
    expect(datedMilestones(list, 'none')).toEqual([])
    expect(datedMilestones(undefined)).toEqual([])
  })

  it('joins markers that would overlap', () => {
    const clusters = clusterMarkers([0, 5, 12, 40, 100], (n) => n, 18)
    expect(clusters.map((c) => c.items)).toEqual([[0, 5, 12], [40], [100]])
  })
})

describe('milestone filtering', () => {
  const tasks = [task('a', { milestone_id: 'm' }), task('b', { milestone_id: 'n' }), task('c')]
  const pick = (milestone: string | null) =>
    filterTasks(tasks, { ...emptyFilters(), milestone }, 'KEY').map((t) => t.id)

  it('narrows to one milestone or to none', () => {
    expect(pick(null)).toEqual(['a', 'b', 'c'])
    expect(pick('m')).toEqual(['a'])
    expect(pick('none')).toEqual(['c'])
    expect(countFilters({ ...emptyFilters(), milestone: 'm' })).toBe(1)
  })

  it('treats a task from a database without milestones as under none', () => {
    const old = task('old')
    delete old.milestone_id
    expect(filterTasks([old], { ...emptyFilters(), milestone: 'none' }, 'KEY')).toHaveLength(1)
  })

  it('is kept in a saved view, and a view saved earlier still reads', () => {
    expect(readView({ filters: { milestone: 'm' } }).filters.milestone).toBe('m')
    expect(readView({ filters: { sprint: 's' } }).filters.milestone).toBeNull()
    expect(readView({ filters: { milestone: 4 } }).filters.milestone).toBeNull()
  })
})

describe('milestone form', () => {
  it('requires a name and treats empty choices as unset', () => {
    expect(milestoneSchema.safeParse({ name: '  ', description: '', targetDate: '', ownerId: '' }).success).toBe(false)
    expect(milestoneSchema.parse({ name: ' Beta ', description: '', targetDate: '', ownerId: '' })).toEqual({
      name: 'Beta',
      description: '',
      targetDate: null,
      ownerId: null,
    })
  })
})
