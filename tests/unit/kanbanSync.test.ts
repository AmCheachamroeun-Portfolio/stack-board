import { describe, expect, it } from 'vitest'
import type { Board, TaskCard } from '#shared/types/models'
import { mergeCards, readTaskEvent } from '#shared/utils/boardSync'
import { createPendingWrites, type TaskEdit } from '#shared/utils/pendingWrites'

const card = (extra: Partial<TaskCard> = {}) =>
  ({
    id: 'IBAN-004',
    column_id: 'review',
    position: 1024,
    version: 1,
    priority: 'medium',
    completed_at: null,
    archived_at: null,
    comment_count: 2,
    ...extra,
  }) as TaskCard
const board = (...tasks: TaskCard[]) => ({ tasks }) as unknown as Board
const moveTo =
  (column_id: string): TaskEdit =>
  (task) => ({ ...task, column_id })
/** A change event as the database sends it: table columns only, no counts. */
const row = (extra: Partial<TaskCard>) => {
  const { comment_count: _count, ...columns } = card(extra)
  return columns as Partial<TaskCard>
}

/** What a tab holds: the cards on screen and the edits it is still saving. */
function tab(initial = card()) {
  const writes = createPendingWrites()
  let shown = board(initial)
  const put = (next: TaskCard) => {
    shown = board(next)
  }
  return {
    writes,
    get card() {
      expect(shown.tasks).toHaveLength(1)
      return shown.tasks[0]!
    },
    move(column: string) {
      const finish = writes.begin(shown.tasks, moveTo(column))
      put(moveTo(column)(shown.tasks[0]!))
      return (saved: boolean) => {
        const next = finish(saved).get(initial.id)
        if (!saved && next) put(next)
      }
    },
    event(extra: Partial<TaskCard>) {
      const result = readTaskEvent(shown, 'UPDATE', row(extra), writes)
      if (result.kind === 'apply') put(result.card)
      return result.kind
    },
    reload(extra: Partial<TaskCard>) {
      put(writes.receive(card(extra)))
    },
  }
}

describe('moving a card between columns', () => {
  it('is one card, in the new column, as soon as it is moved', () => {
    const t = tab()
    t.move('done')
    expect(t.card.column_id).toBe('done')
  })

  it('keeps counts the event does not carry', () => {
    const t = tab()
    expect(t.event({ column_id: 'done', version: 2 })).toBe('apply')
    expect(t.card).toMatchObject({ column_id: 'done', comment_count: 2 })
  })
})

describe('repeated and late events', () => {
  it('applies an event once however often it arrives', () => {
    const t = tab()
    expect(t.event({ column_id: 'done', version: 2 })).toBe('apply')
    expect(t.event({ column_id: 'done', version: 2 })).toBe('ignore')
  })

  it('ignores an event that arrives after a newer one', () => {
    const t = tab()
    t.event({ column_id: 'done', version: 3 })
    expect(t.event({ column_id: 'progress', version: 2 })).toBe('ignore')
    expect(t.card.column_id).toBe('done')
  })

  it('fetches a card it does not have instead of adding a second copy', () => {
    const t = tab()
    expect(readTaskEvent(board(), 'UPDATE', row({ version: 2 }), t.writes)).toEqual({ kind: 'fetch', id: 'IBAN-004' })
    expect(readTaskEvent(board(t.card), 'INSERT', row({}), t.writes)).toEqual({ kind: 'fetch', id: 'IBAN-004' })
    const fetched = { requested: ['IBAN-004'], cards: [card(), card()], positions: [] }
    expect(mergeCards(board(), fetched).tasks).toHaveLength(1)
    expect(mergeCards(board(card()), fetched).tasks).toHaveLength(1)
  })
})

describe('several moves in a row', () => {
  it('is not pulled back by the echo of the first move while the second is saving', () => {
    const t = tab()
    const first = t.move('progress')
    t.move('done')
    t.event({ column_id: 'progress', version: 2 })
    expect(t.card.column_id).toBe('done')
    first(true)
    expect(t.card.column_id).toBe('done')
  })

  it('is not moved back by a reload that lands in the middle', () => {
    const t = tab()
    t.move('done')
    t.reload({ column_id: 'review' })
    expect(t.card.column_id).toBe('done')
  })
})

describe('failed saves', () => {
  it('returns the card to where it was', () => {
    const t = tab()
    t.move('done')(false)
    expect(t.card.column_id).toBe('review')
  })

  it('keeps a later move when an earlier one fails', () => {
    const t = tab()
    const first = t.move('progress')
    const second = t.move('done')
    first(false)
    expect(t.card.column_id).toBe('done')
    second(true)
    expect(t.card.column_id).toBe('done')
  })

  it('goes back to the saved column, not an unsaved one, when both fail', () => {
    const t = tab()
    const first = t.move('progress')
    const second = t.move('done')
    first(false)
    second(false)
    expect(t.card.column_id).toBe('review')
  })

  it('keeps the first move when only the second fails', () => {
    const t = tab()
    const first = t.move('progress')
    const second = t.move('done')
    first(true)
    second(false)
    expect(t.card.column_id).toBe('progress')
  })
})

describe('two people changing the same card', () => {
  it('keeps my unsaved move on screen over theirs, and shows theirs if mine fails', () => {
    const t = tab()
    const mine = t.move('done')
    t.event({ column_id: 'backlog', priority: 'urgent', version: 2 })
    expect(t.card).toMatchObject({ column_id: 'done', priority: 'urgent' })
    mine(false)
    expect(t.card).toMatchObject({ column_id: 'backlog', priority: 'urgent' })
  })

  it('applies theirs directly once nothing of mine is pending', () => {
    const t = tab()
    t.move('done')(true)
    t.event({ column_id: 'backlog', version: 3 })
    expect(t.card.column_id).toBe('backlog')
    expect(t.writes.server('IBAN-004')).toBeUndefined()
  })

  it('forgets pending edits when the account changes', () => {
    const t = tab()
    t.move('done')
    t.writes.clear()
    expect(t.writes.receive(card()).column_id).toBe('review')
  })
})
