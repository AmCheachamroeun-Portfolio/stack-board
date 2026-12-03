import { describe, expect, it } from 'vitest'
import type { Board, TaskCard } from '#shared/types/models'
import { childChange, mergeCards } from '#shared/utils/boardSync'

const card = (id: string, position: number, extra: Partial<TaskCard> = {}) =>
  ({ id, position, version: 1, title: id, ...extra }) as TaskCard
const board = (...tasks: TaskCard[]) => ({ tasks }) as unknown as Board
const titles = (b: Board) => b.tasks.map((t) => t.title)

describe('mergeCards', () => {
  it('replaces only the refreshed card and keeps the others as the same objects', () => {
    const before = board(card('a', 1), card('b', 2))
    const after = mergeCards(before, {
      requested: ['b'],
      cards: [card('b', 2, { version: 2, title: 'B2' })],
      positions: [],
    })
    expect(titles(after)).toEqual(['a', 'B2'])
    expect(after.tasks[0]).toBe(before.tasks[0])
  })

  it('adds new cards in position order', () => {
    const after = mergeCards(board(card('a', 1), card('c', 3)), {
      requested: ['b'],
      cards: [card('b', 2)],
      positions: [],
    })
    expect(titles(after)).toEqual(['a', 'b', 'c'])
  })

  it('removes a requested card the server no longer returns', () => {
    const after = mergeCards(board(card('a', 1), card('b', 2)), { requested: ['a'], cards: [], positions: [] })
    expect(titles(after)).toEqual(['b'])
  })

  it('never rolls a card back to an older version', () => {
    const newer = card('a', 1, { version: 5, title: 'newer' })
    const after = mergeCards(board(newer), { requested: ['a'], cards: [card('a', 1, { version: 4 })], positions: [] })
    expect(after.tasks[0]).toBe(newer)
  })

  it('accepts the same version, because counts can change without it', () => {
    const after = mergeCards(board(card('a', 1)), {
      requested: ['a'],
      cards: [card('a', 1, { comment_count: 3 })],
      positions: [],
    })
    expect(after.tasks[0]!.comment_count).toBe(3)
  })

  it('applies a renumbered column and re-sorts', () => {
    const after = mergeCards(board(card('a', 1), card('b', 1.5)), {
      requested: [],
      cards: [],
      positions: [
        { id: 'b', position: 1024 },
        { id: 'a', position: 2048 },
      ],
    })
    expect(titles(after)).toEqual(['b', 'a'])
  })
})

describe('childChange', () => {
  it('refreshes one card when the event names it', () => expect(childChange({ task_id: 't' })).toEqual({ ids: ['t'] }))
  it('reloads the board when it does not', () => expect(childChange({})).toEqual({ full: true }))
})
