import { describe, expect, it } from 'vitest'
import { dueLabel, dueState, formatDate, formatDateTime, groupByDue } from '#shared/utils/dates'

const now = new Date(2026, 11, 3, 15, 0)
const task = (due_date: string | null, completed_at: string | null = null) => ({ due_date, completed_at })

describe('deadlines', () => {
  it('words nearby dates relatively', () => {
    expect(dueLabel('2026-12-03', now)).toBe('Today')
    expect(dueLabel('2026-12-04', now)).toBe('Tomorrow')
    expect(dueLabel('2026-12-02', now)).toBe('Yesterday')
    expect(dueLabel('2026-11-28', now)).toBe('5d late')
    expect(dueLabel('2026-12-20', now)).toBe('20 Dec')
    expect(dueLabel('2028-01-05', now)).toBe('5 Jan 2028')
  })
  it('never calls a finished task overdue', () => {
    expect(dueState(task('2020-01-01', '2020-01-02T00:00:00Z'), now)).toBe('completed')
    expect(dueState(task('2020-01-01'), now)).toBe('overdue')
    expect(dueState(task('2026-12-03'), now)).toBe('today')
    expect(dueState(task(null), now)).toBe('none')
  })
  it('puts every task in exactly one group', () => {
    const tasks = [task('2026-12-01'), task('2026-12-03'), task('2026-12-30'), task(null), task(null, 'x')]
    const groups = groupByDue(tasks, now)
    expect(groups.map((g) => g.tasks.length)).toEqual([1, 1, 1, 1, 1])
  })
})

describe('formatting preferences', () => {
  it('applies the chosen date style and clock', () => {
    expect(formatDate('2026-12-03', 'dmy')).toBe('03/12/2026')
    expect(formatDate('2026-12-03', 'iso')).toBe('2026-12-03')
    expect(formatDate(null)).toBe('')
    expect(formatDateTime('2026-12-03T15:05:00', 'medium', '12h')).toBe('3 Dec 2026, 3:05 PM')
  })
})
