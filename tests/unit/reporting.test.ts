import { describe, expect, it } from 'vitest'
import { activityText } from '~/utils/activity'
import { toMessage } from '~/utils/errors'
import { burndownSeries } from '#shared/utils/burndown'
import { describeNotification, notificationPath } from '#shared/utils/notifications'

const day = (value: string, points: number, count = 0) => ({
  day: value,
  remaining_points: points,
  remaining_count: count,
  scope_points: points ? 20 : 0,
  scope_count: count,
})

describe('burndown', () => {
  it('has nothing to draw without history', () => {
    expect(burndownSeries([], '2026-12-10')).toBeNull()
  })
  it('leaves days that have not happened empty instead of forecasting', () => {
    const series = burndownSeries([day('2026-12-01', 20), day('2026-12-02', 12)], '2026-12-05')!
    expect(series.remaining).toEqual([20, 12, null, null, null])
    expect(series.ideal).toEqual([20, 15, 10, 5, 0])
    expect(series.unit).toBe('points')
  })
  it('falls back to counting tasks when nothing is estimated', () => {
    expect(burndownSeries([day('2026-12-01', 0, 4)], null)).toMatchObject({ unit: 'tasks', remaining: [4] })
  })
})

describe('notifications', () => {
  it('names the person and the task', () => {
    const text = describeNotification({
      type: 'task_mentioned',
      data: { actor: 'Dara', key: 'FIELD', number: 4, title: 'Sync' },
    })
    expect(text).toEqual({ headline: 'Dara mentioned you on FIELD-004', detail: 'Sync' })
  })
  it('links to the most specific place available', () => {
    expect(notificationPath({ type: 'comment_added', project_id: 'p', task_id: 't' })).toBe('/p/p/board?task=t')
    expect(notificationPath({ type: 'sprint_update', project_id: 'p', task_id: null })).toBe('/p/p/backlog')
    expect(notificationPath({ type: 'workspace_invitation', project_id: null, task_id: null })).toBe('/inbox')
  })
})

describe('messages shown to people', () => {
  it('words activity records', () => {
    expect(activityText('task.moved', { key: 'WEB', number: 2, column: 'Done' })).toBe('moved WEB-002 to Done')
    expect(activityText('something.new', null)).toBe('something.new')
  })
  it('never surfaces raw database text', () => {
    expect(toMessage({ code: '23505', message: 'duplicate key value violates constraint "x"' })).toBe(
      'That already exists.',
    )
    expect(toMessage({ code: '42P01', message: 'relation "secret" does not exist' })).toBe(
      'Something went wrong. Please try again.',
    )
    expect(toMessage({ code: 'P0001', message: 'The owner cannot be removed' })).toBe('The owner cannot be removed')
  })
})
