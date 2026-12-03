import { describe, expect, it } from 'vitest'
import { emptyFilters } from '#shared/utils/tasks'
import { readView } from '#shared/utils/views'

describe('readView', () => {
  it('keeps a complete view', () => {
    const view = {
      filters: { ...emptyFilters(), priorities: ['high' as const], sprint: 's1' },
      sort: 'due' as const,
      group: 'status' as const,
    }
    expect(readView(view)).toEqual(view)
  })
  it('replaces anything unusable with the default', () => {
    expect(readView({ filters: { assignees: 'all', hideCompleted: 'yes', extra: 1 }, sort: 'random' })).toEqual({
      filters: emptyFilters(),
      sort: 'manual',
      group: 'none',
    })
    expect(readView(null).filters).toEqual(emptyFilters())
  })
})
