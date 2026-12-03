import { describe, expect, it } from 'vitest'
import { byPosition, neighbourTarget, POSITION_GAP, positionBefore } from '#shared/utils/ordering'

const items = [
  { id: 'a', position: 1024 },
  { id: 'b', position: 2048 },
  { id: 'c', position: 3072 },
]

describe('positionBefore', () => {
  it('ranks between two neighbours', () => {
    expect(positionBefore(items, 'c', 'b')).toBe(1536)
  })
  it('ranks ahead of the first item', () => {
    expect(positionBefore(items, 'c', 'a')).toBe(0)
  })
  it('appends when there is no target or the target is unknown', () => {
    expect(positionBefore(items, 'a', null)).toBe(3072 + POSITION_GAP)
    expect(positionBefore(items, 'a', 'missing')).toBe(3072 + POSITION_GAP)
  })
  it('ignores the moving item when looking for neighbours', () => {
    expect(positionBefore(items, 'b', 'c')).toBe(2048)
  })
  it('starts an empty column at one gap', () => {
    expect(positionBefore([], 'a', null)).toBe(POSITION_GAP)
  })
})

describe('neighbourTarget', () => {
  const ids = ['a', 'b', 'c']
  it('returns the item to insert before for each direction', () => {
    expect(neighbourTarget(ids, 'b', -1)).toBe('a')
    expect(neighbourTarget(ids, 'a', 1)).toBe('c')
    expect(neighbourTarget(ids, 'b', 1)).toBeNull()
  })
  it('refuses to move past either end', () => {
    expect(neighbourTarget(ids, 'a', -1)).toBeUndefined()
    expect(neighbourTarget(ids, 'c', 1)).toBeUndefined()
    expect(neighbourTarget(ids, 'z', 1)).toBeUndefined()
  })
})

it('breaks position ties by id so every client sorts the same way', () => {
  const tied = [
    { id: 'b', position: 1 },
    { id: 'a', position: 1 },
  ]
  expect([...tied].sort(byPosition).map((i) => i.id)).toEqual(['a', 'b'])
})
