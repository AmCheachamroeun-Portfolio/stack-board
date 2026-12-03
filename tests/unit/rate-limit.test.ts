import { describe, expect, it } from 'vitest'
import { rateLimit } from '~~/server/utils/rateLimit'

describe('rateLimit', () => {
  it('allows the limit, blocks the next call, then recovers after the window', () => {
    const run = (at: number) => rateLimit('k', 2, 1000, at)
    expect([run(0), run(1), run(2)]).toEqual([true, true, false])
    expect(run(1001)).toBe(true)
  })
  it('keeps separate budgets per key', () => {
    expect(rateLimit('one', 1, 1000, 0)).toBe(true)
    expect(rateLimit('two', 1, 1000, 0)).toBe(true)
    expect(rateLimit('one', 1, 1000, 0)).toBe(false)
  })
})
