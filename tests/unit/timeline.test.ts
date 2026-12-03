import { describe, expect, it } from 'vitest'
import { connector, fromDay, reschedule, spanOf, timelineHeader, timelineRange, toDay } from '#shared/utils/timeline'

const task = (start_date: string | null, due_date: string | null) => ({ start_date, due_date })
const span = (start: string, end: string) => spanOf(task(start, end))!

describe('calendar days', () => {
  it('round trip across month, year, leap day and daylight saving boundaries', () => {
    for (const date of ['2026-12-31', '2027-01-01', '2028-02-29', '2026-03-29', '2026-10-25'])
      expect(fromDay(toDay(date))).toBe(date)
    expect(toDay('2027-01-01') - toDay('2026-12-31')).toBe(1)
    expect(toDay('2028-03-01') - toDay('2028-02-28')).toBe(2)
  })

  it('do not depend on the time zone of the machine', () => {
    const before = process.env.TZ
    const results = ['Pacific/Kiritimati', 'America/Los_Angeles', 'Asia/Phnom_Penh'].map((zone) => {
      process.env.TZ = zone
      return [toDay('2026-12-03'), fromDay(toDay('2026-12-03'))]
    })
    process.env.TZ = before
    expect(new Set(results.map((r) => r.join())).size).toBe(1)
    expect(results[0]![1]).toBe('2026-12-03')
  })
})

describe('bars', () => {
  it('come from whichever dates a task has', () => {
    expect(spanOf(task(null, null))).toBeNull()
    expect(span('2026-12-01', '2026-12-03')).toMatchObject({ kind: 'range' })
    expect(span('2026-12-01', '2026-12-03').end - span('2026-12-01', '2026-12-03').start).toBe(2)
    expect(spanOf(task(null, '2026-12-03'))).toMatchObject({ kind: 'due', start: toDay('2026-12-03') })
    expect(spanOf(task('2026-12-03', null))).toMatchObject({ kind: 'start', end: toDay('2026-12-03') })
  })
})

describe('rescheduling', () => {
  it('moves every date a task has, and only those', () => {
    expect(reschedule(task('2026-12-30', '2027-01-02'), 'move', 3)).toEqual({
      start_date: '2027-01-02',
      due_date: '2027-01-05',
    })
    expect(reschedule(task(null, '2026-12-03'), 'move', -3)).toEqual({ due_date: '2026-11-30' })
    expect(reschedule(task('2026-12-03', null), 'move', 1)).toEqual({ start_date: '2026-12-04' })
  })

  it('never lets the start pass the deadline', () => {
    const t = task('2026-12-01', '2026-12-05')
    expect(reschedule(t, 'start', 30)).toEqual({ start_date: '2026-12-05' })
    expect(reschedule(t, 'end', -30)).toEqual({ due_date: '2026-12-01' })
    expect(reschedule(t, 'end', 2)).toEqual({ due_date: '2026-12-07' })
  })

  it('adds the missing date when an open end is pulled out', () => {
    expect(reschedule(task(null, '2026-12-10'), 'start', -4)).toEqual({ start_date: '2026-12-06' })
    expect(reschedule(task('2026-12-10', null), 'end', 4)).toEqual({ due_date: '2026-12-14' })
  })

  it('changes nothing when there is nothing to change', () => {
    expect(reschedule(task('2026-12-01', '2026-12-05'), 'move', 0)).toBeNull()
    expect(reschedule(task(null, null), 'move', 2)).toBeNull()
    expect(reschedule(task(null, '2026-12-10'), 'start', 5)).toBeNull()
    expect(reschedule(task('2026-12-05', '2026-12-05'), 'end', -1)).toBeNull()
  })
})

describe('the visible range', () => {
  const today = toDay('2026-12-03')

  it('includes today and every date, starting on a Monday', () => {
    const range = timelineRange([span('2026-10-14', '2027-03-02')], today, 'week')
    expect(range.from).toBeLessThanOrEqual(toDay('2026-10-07'))
    expect(range.to).toBeGreaterThanOrEqual(toDay('2027-03-02'))
    expect(new Date(range.from * 86_400_000).getUTCDay()).toBe(1)
    const empty = timelineRange([], today, 'day')
    expect(empty.from).toBeLessThan(today)
    expect(empty.to - empty.from).toBeGreaterThanOrEqual(41)
  })

  it('starts on the first of a month when zoomed out', () => {
    expect(fromDay(timelineRange([], today, 'month').from)).toMatch(/-01$/)
  })

  it('is cut off rather than drawing decades for a mistyped year', () => {
    const range = timelineRange([span('1026-12-01', '9026-12-01')], today, 'day')
    expect(range.to - range.from).toBeLessThan(2300)
  })

  it('has headers that cover it exactly', () => {
    for (const zoom of ['day', 'week', 'month'] as const) {
      const { from, to } = timelineRange([span('2026-12-20', '2027-01-20')], today, zoom)
      const { top, bottom } = timelineHeader(from, to, zoom)
      for (const row of [top, bottom]) {
        expect(row[0]!.from).toBe(from)
        expect(row.reduce((sum, segment) => sum + segment.days, 0)).toBe(to - from + 1)
      }
    }
  })
})

describe('dependency lines', () => {
  const box = (left: number, right: number, middle: number) => ({ left, right, middle })

  it('turn once when the waiting task starts later', () => {
    expect(connector(box(0, 40, 18), box(100, 140, 54))).toBe('M40 18H48V54H100')
  })

  it('go round between the rows when the dates overlap', () => {
    expect(connector(box(0, 80, 18), box(40, 140, 54))).toBe('M80 18H88V35H32V54H40')
  })
})
