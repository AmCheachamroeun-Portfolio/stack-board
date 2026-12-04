import { describe, expect, it } from 'vitest'
import type { Board, Milestone, TaskCard } from '#shared/types/models'
import { exportTasks, readImport } from '#shared/utils/csv'
import { assignableMilestones, defaultMilestone, milestoneOption } from '#shared/utils/milestones'
import { groupTasks, sortTasks } from '#shared/utils/tasks'
import { describeTemplate } from '#shared/utils/templates'
import { readView } from '#shared/utils/views'

const milestone = (id: string, extra: Partial<Milestone> = {}) =>
  ({ id, name: id, target_date: null, completed_at: null, archived_at: null, ...extra }) as Milestone
const goals = [
  milestone('Later'),
  milestone('Beta', { target_date: '2027-01-10' }),
  milestone('Alpha', { target_date: '2027-01-01', completed_at: '2026-12-01T00:00:00Z' }),
  milestone('Old', { archived_at: '2026-11-01T00:00:00Z' }),
]
const task = (id: string, milestone_id: string | null, position = 0) =>
  ({ id, milestone_id, position, title: id }) as unknown as TaskCard

describe('milestones in lists', () => {
  it('offers everything except archived ones, nearest target first', () => {
    expect(assignableMilestones(goals).map(milestoneOption)).toEqual(['Alpha (completed)', 'Beta', 'Later'])
    expect(assignableMilestones(undefined)).toEqual([])
  })

  it('starts new work under the milestone a view is narrowed to, when it can take it', () => {
    expect(defaultMilestone(goals, 'Beta')).toBe('Beta')
    expect(defaultMilestone(goals, 'Old')).toBe('')
    expect(defaultMilestone(goals, 'none')).toBe('')
    expect(defaultMilestone(goals, null)).toBe('')
  })

  const tasks = [task('loose', null), task('later', 'Later'), task('beta', 'Beta'), task('alpha', 'Alpha')]

  it('sorts by target date with tasks under none last', () => {
    expect(sortTasks(tasks, 'milestone', goals).map((t) => t.id)).toEqual(['alpha', 'beta', 'later', 'loose'])
  })

  it('groups the same way, listing an archived milestone only while it holds tasks', () => {
    const board = { columns: [], members: [], milestones: goals }
    expect(groupTasks(tasks, 'milestone', board).map((g) => g.label)).toEqual([
      'Alpha',
      'Beta',
      'Later',
      'No milestone',
    ])
    const held = groupTasks([task('kept', 'Old')], 'milestone', board).find((g) => g.label === 'Old')
    expect(held?.tasks).toHaveLength(1)
  })

  it('keeps the new sort and grouping in saved views', () => {
    expect(readView({ sort: 'milestone', group: 'milestone' })).toMatchObject({ sort: 'milestone', group: 'milestone' })
  })

  it('names a template’s milestone in its summary', () => {
    const template = { checklist: [], subtasks: [], label_names: [], estimate_hours: null, description_text: '' }
    expect(describeTemplate({ ...template, milestone_name: 'Beta' })).toBe('milestone “Beta”')
    expect(describeTemplate(template)).toBe('')
  })
})

describe('milestones in CSV files', () => {
  const board = {
    project: { key: 'WEB' },
    columns: [],
    labels: [],
    sprints: [],
    members: [],
    milestones: goals,
    tasks: [
      {
        number: 1,
        title: 'Ship',
        column_id: 'c',
        priority: 'none',
        type: 'task',
        assignee_ids: [],
        label_ids: [],
        sprint_id: null,
        milestone_id: 'Beta',
      },
    ],
  } as unknown as Board

  it('reads back what it wrote', () => {
    const preview = readImport(exportTasks(board).replace(',,Ship', ',Ship'), board)
    expect(preview.errors).toEqual([])
    expect(preview.rows[0]!.milestone_id).toBe('Beta')
    expect(preview.ignored).not.toContain('Milestone')
  })

  it('matches names without regard to case', () => {
    expect(readImport('Title,Milestone\nA,beta\nB,', board).rows.map((r) => r.milestone_id)).toEqual([
      'Beta',
      undefined,
    ])
  })

  it('stops on a milestone it cannot use', () => {
    expect(readImport('Title,Milestone\nA,Missing\nB,Old', board).errors).toEqual([
      'Row 2: there is no milestone named “Missing”.',
      'Row 3: the milestone “Old” is archived.',
    ])
  })

  it('leaves the column alone where the database has no milestones', () => {
    const preview = readImport('Title,Milestone\nA,Beta', { columns: [], labels: [] })
    expect(preview.ignored).toEqual(['Milestone'])
    expect(preview.errors).toEqual([])
  })
})
