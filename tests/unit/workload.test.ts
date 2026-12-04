import { describe, expect, it } from 'vitest'
import type { Workload, WorkloadMember, WorkloadTask } from '../../shared/types/workload'
import {
  buckets,
  buildWorkload,
  calendarFor,
  hoursText,
  loadReasons,
  loadStatus,
  noFilters,
  placeEffort,
  remainingHours,
  type WorkloadOptions,
} from '../../shared/utils/workload'

// A Friday.
const today = '2026-12-04'
const week = { weekly_hours: 40, working_days: [1, 2, 3, 4, 5] }
const member = (id: string, patch: Partial<WorkloadMember> = {}): WorkloadMember => ({
  user_id: id,
  role: 'member',
  full_name: id,
  avatar_path: null,
  weekly_hours: null,
  working_days: null,
  allocation: null,
  allocated_total: null,
  ...patch,
})
let n = 0
const task = (patch: Partial<WorkloadTask> = {}): WorkloadTask => ({
  id: `t${++n}`,
  project_id: 'p',
  number: n,
  title: 'x',
  priority: 'none',
  category: 'unstarted',
  milestone_id: null,
  start_date: null,
  due_date: null,
  estimate_hours: null,
  completed_at: null,
  tracked_seconds: 0,
  assignee_ids: ['a'],
  ...patch,
})
const data = (patch: Partial<Workload> = {}): Workload => ({
  default: week,
  can_configure: false,
  can_allocate: false,
  members: [member('a'), member('b')],
  exceptions: [],
  tasks: [],
  time: [],
  projects: [],
  milestones: [],
  ...patch,
})
const options = (patch: Partial<WorkloadOptions> = {}): WorkloadOptions => ({
  from: '2026-11-30',
  to: '2026-12-13',
  today,
  mode: 'week',
  project: false,
  filters: noFilters(),
  ...patch,
})
const first = (result: ReturnType<typeof buildWorkload>) => result.members[0]!

describe('availability', () => {
  it('divides the week over the working days', () => {
    const hours = calendarFor(member('a'), week, [])
    expect(hours('2026-12-04')).toBe(8)
    expect(hours('2026-12-05')).toBe(0)
    expect(calendarFor(member('a', { weekly_hours: 12, working_days: [6, 7] }), week, [])('2026-12-05')).toBe(6)
  })

  it('lets exceptions replace working days only, the tighter one winning', () => {
    const away = (hours: number, start: string, end: string) => ({
      id: start + hours,
      user_id: 'a',
      start_date: start,
      end_date: end,
      hours_per_day: hours,
    })
    const hours = calendarFor(member('a'), week, [
      away(4, '2026-12-04', '2026-12-08'),
      away(0, '2026-12-07', '2026-12-07'),
      { ...away(0, '2026-12-04', '2026-12-30'), user_id: 'b' },
    ])
    expect([hours('2026-12-04'), hours('2026-12-05'), hours('2026-12-07'), hours('2026-12-09')]).toEqual([4, 0, 0, 8])
  })
})

describe('placing effort', () => {
  const hours = calendarFor(member('a'), week, [])

  it('spreads over available days up to the due date', () => {
    expect(placeEffort(task({ due_date: '2026-12-08' }), 9, hours, today)).toEqual([
      ['2026-12-04', 3],
      ['2026-12-07', 3],
      ['2026-12-08', 3],
    ])
  })

  it('waits for the start date', () => {
    expect(placeEffort(task({ start_date: '2026-12-08', due_date: '2026-12-09' }), 4, hours, today)).toEqual([
      ['2026-12-08', 2],
      ['2026-12-09', 2],
    ])
  })

  it('puts overdue work on the first available day from today', () => {
    expect(placeEffort(task({ due_date: '2026-11-01' }), 5, hours, '2026-12-05')).toEqual([['2026-12-07', 5]])
  })

  it('keeps overdue work on today when the person is away for the coming week', () => {
    const away = calendarFor(member('a'), week, [
      { id: 'e', user_id: 'a', start_date: today, end_date: '2027-01-31', hours_per_day: 0 },
    ])
    expect(placeEffort(task({ due_date: '2026-12-01' }), 5, away, today)).toEqual([[today, 5]])
  })

  it('puts everything on the due date when no earlier day is available', () => {
    expect(placeEffort(task({ due_date: '2026-12-06', start_date: '2026-12-05' }), 5, hours, today)).toEqual([
      ['2026-12-06', 5],
    ])
  })

  it('cannot place work without a due date', () => {
    expect(placeEffort(task(), 5, hours, today)).toBeNull()
  })

  it('never lets remaining effort go below zero or invents an estimate', () => {
    expect(remainingHours(task({ estimate_hours: 2, tracked_seconds: 3 * 3600 }))).toBe(0)
    expect(remainingHours(task({ estimate_hours: 2, tracked_seconds: 1800 }))).toBe(1.5)
    expect(remainingHours(task({ tracked_seconds: 1800 }))).toBeNull()
  })
})

describe('workload', () => {
  it('counts a shared task once in total', () => {
    const result = buildWorkload(
      data({ tasks: [task({ estimate_hours: 10, due_date: today, assignee_ids: ['a', 'b'] })] }),
      options(),
    )
    expect(result.members.map((m) => m.planned)).toEqual([5, 5])
    expect(result.members.map((m) => m.estimated)).toEqual([5, 5])
  })

  it('counts capacity from today only', () => {
    // Friday this week, then Monday to Friday next week.
    expect(first(buildWorkload(data(), options())).capacity).toBe(48)
    const over = buildWorkload(data(), options({ from: '2026-11-02', to: '2026-11-08' }))
    expect(over.columns).toEqual([])
    expect(first(over).capacity).toBe(0)
  })

  it('keeps unestimated, undated and later work apart from the planned hours', () => {
    const load = first(
      buildWorkload(
        data({
          tasks: [
            task({ due_date: today }),
            task({ estimate_hours: 3 }),
            task({ estimate_hours: 4, start_date: '2027-01-04', due_date: '2027-01-04' }),
            task({ estimate_hours: 2, due_date: today }),
          ],
        }),
        options(),
      ),
    )
    expect(load).toMatchObject({ open: 4, unestimated: 1, undated: 3, outside: 4, planned: 2, remaining: 9 })
  })

  it('explains why someone is over', () => {
    const load = first(
      buildWorkload(
        data({
          tasks: [task({ estimate_hours: 60, due_date: '2026-11-30' }), task({ due_date: '2026-12-09' })],
        }),
        options(),
      ),
    )
    expect(load.status).toBe('over')
    expect(load.buckets.map((b) => b.status)).toEqual(['over', 'idle'])
    expect(loadReasons(load, false)).toEqual([
      '60h is planned against 48h available.',
      '60h is overdue work, counted as due now.',
      '1 of 2 days is over capacity.',
      '1 open task has no estimate and is not in these hours.',
    ])
  })

  it('limits capacity by the allocation only when one project is in view', () => {
    const shared = data({
      members: [member('a', { allocation: 25 })],
      tasks: [task({ estimate_hours: 13, due_date: today })],
    })
    const project = first(buildWorkload(shared, options({ project: true })))
    expect(project.capacity).toBe(12)
    expect(project.status).toBe('over')
    expect(first(buildWorkload(shared, options())).capacity).toBe(48)
  })

  it('applies the filters to tasks, finished work and logged time alike', () => {
    const urgent = { priority: 'urgent' as const }
    const set = data({
      tasks: [
        task({ ...urgent, estimate_hours: 1, due_date: today }),
        task({ estimate_hours: 5, due_date: today }),
        task({ ...urgent, completed_at: `${today}T10:00:00` }),
        task({ ...urgent, completed_at: '2026-10-01T10:00:00' }),
        task({ assignee_ids: [] }),
        task({ ...urgent, assignee_ids: [], estimate_hours: 2, due_date: '2026-12-01' }),
      ],
      time: [
        { user_id: 'a', task_id: 'x', seconds: 3600, priority: 'urgent', category: 'started', milestone_id: null },
        { user_id: 'a', task_id: 'y', seconds: 7200, priority: 'none', category: 'started', milestone_id: null },
      ],
    })
    const result = buildWorkload(set, options({ filters: { ...noFilters(), priority: 'urgent' } }))
    expect(first(result)).toMatchObject({ open: 1, completed: 1, planned: 1, tracked: 1 })
    expect(result.unassigned).toMatchObject({ remaining: 2, unestimated: 0, overdue: 1 })
    expect(buildWorkload(set, options({ filters: { ...noFilters(), member: 'b' } })).unassigned.tasks).toEqual([])
  })

  it('leaves out viewers who take no part', () => {
    const result = buildWorkload(data({ members: [member('a'), member('v', { role: 'viewer' })] }), options())
    expect(result.members.map((m) => m.member.user_id)).toEqual(['a'])
  })
})

describe('presentation', () => {
  it('groups days into weeks that start on Monday', () => {
    expect(buckets('2026-11-30', '2026-12-09', 'week', today)).toEqual([
      { key: '2026-11-30', from: '2026-12-04', to: '2026-12-06' },
      { key: '2026-12-07', from: '2026-12-07', to: '2026-12-09' },
    ])
    expect(buckets('2026-11-30', '2026-12-05', 'day', today)).toHaveLength(2)
  })

  it('names the load', () => {
    expect([loadStatus(0, 8), loadStatus(6, 8), loadStatus(6.8, 8), loadStatus(8, 8), loadStatus(8.1, 8)]).toEqual([
      'idle',
      'within',
      'near',
      'near',
      'over',
    ])
    expect(loadStatus(1, 0)).toBe('over')
    expect([hoursText(0), hoursText(0.01), hoursText(2.25), hoursText(8)]).toEqual(['0h', '<0.1h', '2.3h', '8h'])
  })
})
