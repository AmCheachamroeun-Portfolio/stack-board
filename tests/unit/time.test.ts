import { describe, expect, it } from 'vitest'
import {
  againstEstimate,
  durationError,
  elapsedSeconds,
  formatClock,
  formatDuration,
  parseDuration,
  totalByDay,
  weekDays,
} from '#shared/utils/time'

describe('durations', () => {
  it.each([
    ['1h 30m', 5400],
    ['1h30', 5400],
    ['2h', 7200],
    ['1.5h', 5400],
    ['1,5 hours', 5400],
    ['45m', 2700],
    ['90 min', 5400],
    ['1:05', 3900],
  ])('reads %s', (text, seconds) => expect(parseDuration(text)).toBe(seconds))

  it.each(['', '30', '1:75', 'soon', '-5m', '1h 30s'])('refuses %j', (text) => expect(parseDuration(text)).toBeNull())

  it('limits an entry to a minute at least and a day at most', () => {
    expect(durationError(parseDuration('0m'))).toContain('between')
    expect(durationError(parseDuration('25h'))).toContain('between')
    expect(durationError(parseDuration('24h'))).toBe('')
    expect(durationError(null)).toContain('such as')
  })

  it('writes them', () => {
    expect([0, 20, 60, 3600, 3900, 90000].map(formatDuration)).toEqual(['0m', '<1m', '1m', '1h', '1h 05m', '25h'])
    expect(formatClock(3729)).toBe('1:02:09')
    expect(formatClock(-4)).toBe('0:00:00')
  })
})

describe('timers', () => {
  const started = '2026-12-04T01:00:00+00:00'
  const at = Date.parse('2026-12-04T01:10:00Z')

  it('counts from the server start time', () => expect(elapsedSeconds(started, at)).toBe(600))
  it('corrects a device clock that is five minutes slow', () =>
    expect(elapsedSeconds(started, at - 300_000, 300_000)).toBe(600))
  it('never goes below zero', () => expect(elapsedSeconds(started, at - 3_600_000)).toBe(0))
})

describe('summaries', () => {
  it('lists a Monday-first week, across month and year ends', () => {
    expect(weekDays('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ])
    expect(weekDays('2028-02-28', 0)[1]).toBe('2028-02-29')
    expect(weekDays('2026-12-06', -1)[0]).toBe('2026-11-23')
  })

  it('adds up a day, ignoring a timer that is still running', () =>
    expect(
      totalByDay([
        { work_date: 'a', duration_seconds: 60 },
        { work_date: 'a', duration_seconds: 120 },
        { work_date: 'a', duration_seconds: null },
      ]),
    ).toEqual({ a: 180 }))

  it('compares with the estimate', () => {
    expect(againstEstimate(null, 100)).toBeNull()
    expect(againstEstimate(2, 3600)).toEqual({ estimate: 7200, remaining: 3600, over: 0, percent: 50 })
    expect(againstEstimate(1, 5400)).toEqual({ estimate: 3600, remaining: 0, over: 1800, percent: 100 })
  })
})
