import { describe, expect, it } from 'vitest'
import type { Board } from '#shared/types/models'
import { exportTasks, parseCsv, readImport, toCsv } from '#shared/utils/csv'

const board = {
  project: { key: 'WEB' },
  columns: [{ id: 'c1', name: 'To Do' }],
  labels: [{ id: 'l1', name: 'API' }],
  sprints: [],
  members: [{ user_id: 'u1', full_name: 'Maya Chen' }],
  tasks: [
    {
      number: 7,
      title: '=HYPERLINK("http://bad")',
      column_id: 'c1',
      priority: 'high',
      type: 'bug',
      assignee_ids: ['u1'],
      label_ids: ['l1'],
      start_date: null,
      due_date: '2026-12-09',
      estimate_hours: null,
      story_points: 3,
      sprint_id: null,
      completed_at: null,
    },
  ],
} as unknown as Board

describe('CSV', () => {
  it('round-trips commas, quotes and line breaks', () => {
    const rows = [['a,b', 'say "hi"', 'two\nlines']]
    expect(parseCsv(toCsv(rows))).toEqual(rows)
  })
  it('skips blank lines and a byte order mark', () => expect(parseCsv('\uFEFFa\r\n\r\nb\n')).toEqual([['a'], ['b']]))
  it('neutralises formulas on export and restores them on import', () => {
    const file = exportTasks(board)
    expect(file).toContain(`"'=HYPERLINK(""http://bad"")"`)
    const preview = readImport(file, board)
    expect(preview.errors).toEqual([])
    expect(preview.rows[0]).toEqual({
      title: '=HYPERLINK("http://bad")',
      column_id: 'c1',
      priority: 'high',
      type: 'bug',
      due_date: '2026-12-09',
      story_points: 3,
      label_ids: ['l1'],
    })
    expect(preview.ignored).toEqual(['Key', 'Assignees', 'Sprint', 'Completed at', 'Milestone'])
  })
  it('reports every problem with its row number', () => {
    const preview = readImport('Title,Status,Due date,Points,Labels\n,Nowhere,2026-02-30,500,Nope', board)
    expect(preview.errors).toHaveLength(5)
    expect(preview.errors.every((e) => e.startsWith('Row 2:'))).toBe(true)
  })
  it('rejects files it cannot use', () => {
    expect(readImport('Name\nx', board).errors[0]).toMatch(/Title/)
    expect(readImport('Title\n"open', board).errors[0]).toMatch(/never closed/)
    expect(readImport(`Title\n${'x\n'.repeat(201)}`, board).errors[0]).toMatch(/up to 200/)
  })
})
