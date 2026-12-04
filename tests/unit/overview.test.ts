import { describe, expect, it } from 'vitest'
import { healthSchema } from '../../shared/schemas'
import type { TaskCard } from '../../shared/types/models'
import { projectTotals, sprintProgress } from '../../shared/utils/overview'
import { doneShare } from '../../shared/utils/tasks'
import { activityText } from '../../app/utils/activity'

const now = new Date(2026, 11, 4, 9)
const task = (patch: Partial<TaskCard> = {}) =>
  ({
    due_date: null,
    completed_at: null,
    archived_at: null,
    estimate_hours: null,
    sprint_id: null,
    ...patch,
  }) as TaskCard

describe('project totals', () => {
  it('counts open, overdue and upcoming tasks', () => {
    const totals = projectTotals(
      [
        task({ due_date: '2026-12-03' }),
        task({ due_date: '2026-12-04' }),
        task({ due_date: '2026-12-11' }),
        task({ due_date: '2026-12-12' }),
        task(),
        task({ due_date: '2026-11-01', completed_at: '2026-12-01T00:00:00Z' }),
        task({ due_date: '2026-11-01', archived_at: '2026-12-01T00:00:00Z' }),
      ],
      now,
    )
    expect(totals).toMatchObject({ total: 6, completed: 1, active: 5, overdue: 1, upcoming: 2, percent: 17 })
  })

  it('does not treat a missing estimate as zero hours of work', () => {
    const totals = projectTotals(
      [
        task({ estimate_hours: 0.1 }),
        task({ estimate_hours: 0.2 }),
        task({ estimate_hours: 0 }),
        task(),
        task({ completed_at: '2026-12-01T00:00:00Z' }),
      ],
      now,
    )
    expect(totals).toMatchObject({ estimatedHours: 0.3, estimated: 3, openWithoutEstimate: 1 })
  })

  it('has no percentage without tasks and reaches 100 only when everything is done', () => {
    expect(projectTotals([], now).percent).toBeNull()
    expect(doneShare(199, 200)).toBe(99)
    expect(doneShare(200, 200)).toBe(100)
    expect(doneShare(0, 3)).toBe(0)
  })

  it('counts only the tasks of the sprint', () => {
    const done = { completed_at: '2026-12-01T00:00:00Z' }
    expect(
      sprintProgress([task({ sprint_id: 's', ...done }), task({ sprint_id: 's' }), task(done)], { id: 's' }),
    ).toEqual({
      total: 2,
      completed: 1,
      percent: 50,
    })
    expect(sprintProgress([], { id: 's' }).percent).toBeNull()
  })
})

describe('project status', () => {
  it('accepts the five statuses or none, and trims the explanation', () => {
    expect(healthSchema.parse({ health: 'at_risk', note: '  late  ' })).toEqual({ health: 'at_risk', note: 'late' })
    expect(healthSchema.parse({ health: '', note: '' })).toEqual({ health: null, note: '' })
    expect(healthSchema.safeParse({ health: 'great', note: '' }).success).toBe(false)
    expect(healthSchema.safeParse({ health: 'on_track', note: 'a'.repeat(1001) }).success).toBe(false)
  })

  it('is worded plainly in the activity list', () => {
    expect(activityText('project.health', { health: 'off_track', from: 'at_risk' })).toBe(
      'marked the project Off track',
    )
    expect(activityText('project.health', { health: null, from: 'on_hold' })).toBe('cleared the project status')
  })
})
