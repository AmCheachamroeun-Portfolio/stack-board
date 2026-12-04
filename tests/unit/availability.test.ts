import { describe, expect, it } from 'vitest'
import { holidaySchema } from '../../shared/schemas'
import type { TaskCard } from '../../shared/types/models'
import type { AvailabilityException, Workload, WorkloadMember, WorkloadTask } from '../../shared/types/workload'
import { attention } from '../../shared/utils/overview'
import {
  buildWorkload,
  byPressure,
  calendarFor,
  dayFor,
  exceptionText,
  noFilters,
  type MemberLoad,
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
const entry = (patch: Partial<AvailabilityException>): AvailabilityException => ({
  id: 'e',
  user_id: 'a',
  start_date: '2026-12-07',
  end_date: '2026-12-07',
  hours_per_day: 0,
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
  members: [member('a')],
  exceptions: [],
  holidays: [],
  tasks: [],
  time: [],
  projects: [],
  milestones: [],
  ...patch,
})
const build = (input: Workload, filters = noFilters()) =>
  buildWorkload(input, { from: '2026-12-07', to: '2026-12-11', today, mode: 'day', project: false, filters })

describe('available hours on a date', () => {
  const monday = '2026-12-07'

  it('gives nothing on a workspace holiday, whatever else is recorded', () => {
    const of = dayFor(
      member('a'),
      week,
      [entry({ kind: 'adjustment', hours_per_day: 12 })],
      [{ id: 'h', day: monday, name: 'Founders day' }],
    )
    expect(of(monday)).toEqual({ state: 'holiday', hours: 0, holiday: 'Founders day' })
    expect(of('2026-12-08')).toEqual({ state: 'working', hours: 8 })
  })

  it('never lets time away add hours, but lets an adjustment raise them', () => {
    expect(calendarFor(member('a'), week, [entry({ kind: 'unavailable', hours_per_day: 20 })])(monday)).toBe(8)
    expect(calendarFor(member('a'), week, [entry({ kind: 'adjustment', hours_per_day: 10 })])(monday)).toBe(10)
    expect(calendarFor(member('a'), week, [entry({ kind: 'leave' })])(monday)).toBe(0)
  })

  it('takes the lowest result where entries overlap', () => {
    const of = dayFor(member('a'), week, [
      entry({ id: '1', kind: 'adjustment', hours_per_day: 6 }),
      entry({ id: '2', kind: 'unavailable', hours_per_day: 3 }),
    ])
    expect(of(monday)).toEqual({ state: 'unavailable', hours: 3 })
  })

  it('does not turn a day off into a working day', () => {
    const of = dayFor(member('a'), week, [
      entry({ start_date: '2026-12-05', end_date: '2026-12-05', hours_per_day: 8 }),
    ])
    expect(of('2026-12-05')).toEqual({ state: 'rest', hours: 0 })
  })

  it('reads entries from a database that has no kinds yet as adjustments', () => {
    expect(dayFor(member('a'), week, [entry({ hours_per_day: 2 })])(monday)).toEqual({ state: 'adjusted', hours: 2 })
  })

  it('ignores other people', () => {
    expect(calendarFor(member('b'), week, [entry({ kind: 'leave' })])(monday)).toBe(8)
  })
})

describe('holidays in the plan', () => {
  it('lowers capacity and moves work to the days that remain', () => {
    const view = build(
      data({
        holidays: [{ id: 'h', day: '2026-12-07', name: 'Holiday' }],
        tasks: [task({ estimate_hours: 16, start_date: '2026-12-07', due_date: '2026-12-09' })],
      }),
    )
    const [a] = view.members
    expect(a!.capacity).toBe(32)
    expect(a!.buckets.map((b) => b.planned)).toEqual([0, 8, 8, 0, 0])
  })

  it('works without the holidays field', () => {
    const input = data()
    delete input.holidays
    expect(build(input).members[0]!.capacity).toBe(40)
  })
})

describe('what the plan lists beside the cards', () => {
  const input = () =>
    data({
      members: [member('a'), member('b')],
      tasks: [
        task({ estimate_hours: 4, tracked_seconds: 5 * 3600, assignee_ids: ['a', 'b'] }),
        task({ estimate_hours: 10, tracked_seconds: 3600 }),
        task({ tracked_seconds: 7200 }),
        task({ assignee_ids: [] }),
        task({ completed_at: '2026-12-08T03:00:00Z', estimate_hours: 99 }),
      ],
    })

  it('counts a shared task once and leaves unestimated work out of the comparison', () => {
    const view = build(input())
    expect(view.effort).toEqual({ estimated: 14, logged: 6, past: 1, tasks: 2 })
    expect(view.unestimated).toHaveLength(2)
  })

  it('narrows both to the person chosen', () => {
    const view = build(input(), { ...noFilters(), member: 'b' })
    expect(view.effort).toMatchObject({ tasks: 1, estimated: 4 })
    expect(view.unestimated).toHaveLength(0)
  })

  it('puts the overloaded first and otherwise keeps the order', () => {
    const load = (id: string, status: MemberLoad['status']) => ({ member: member(id), status }) as MemberLoad
    const sorted = byPressure([load('a', 'idle'), load('b', 'within'), load('c', 'over'), load('d', 'within')])
    expect(sorted.map((m) => m.member.user_id)).toEqual(['c', 'b', 'd', 'a'])
  })
})

describe('wording and input', () => {
  it('describes an entry', () => {
    expect(exceptionText({ kind: 'leave', hours_per_day: 0 })).toBe('leave')
    expect(exceptionText({ kind: 'unavailable', hours_per_day: 0 })).toBe('unavailable')
    expect(exceptionText({ kind: 'unavailable', hours_per_day: 3 })).toBe('unavailable, 3h a day left')
    expect(exceptionText({ hours_per_day: 0 })).toBe('away')
    expect(exceptionText({ hours_per_day: 4 })).toBe('4h a day')
  })

  it('wants a date and a short name for a holiday', () => {
    expect(holidaySchema.safeParse({ day: '2026-12-07', name: '  Day  ' }).data?.name).toBe('Day')
    expect(holidaySchema.safeParse({ day: '', name: 'x' }).success).toBe(false)
    expect(holidaySchema.safeParse({ day: '2026-12-07', name: '   ' }).success).toBe(false)
    expect(holidaySchema.safeParse({ day: '2026-12-07', name: 'x'.repeat(81) }).success).toBe(false)
  })
})

describe('deadlines on the overview', () => {
  const card = (patch: Partial<TaskCard>) =>
    ({ number: 1, due_date: null, completed_at: null, archived_at: null, ...patch }) as TaskCard

  it('splits late from coming, soonest first, and ignores finished or archived work', () => {
    const lists = attention(
      [
        card({ number: 1, due_date: '2026-12-11' }),
        card({ number: 2, due_date: '2026-12-04' }),
        card({ number: 3, due_date: '2026-12-12' }),
        card({ number: 4, due_date: '2026-12-01' }),
        card({ number: 5, due_date: '2026-11-01' }),
        card({ number: 6, due_date: '2026-11-01', completed_at: 'x' }),
        card({ number: 7, due_date: '2026-11-01', archived_at: 'x' }),
        card({ number: 8 }),
      ],
      new Date(2026, 11, 4, 9),
    )
    expect(lists.overdue.map((t) => t.number)).toEqual([5, 4])
    expect(lists.upcoming.map((t) => t.number)).toEqual([2, 1])
  })
})
