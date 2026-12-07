import type { MoveReport } from '../types/bulk'
import { t, tp } from './i18n'

/** What the person should know before moving: what comes along, what is made, and what is left behind. */
export function describeMove(report: MoveReport) {
  const gains: string[] = []
  const losses: string[] = []
  if (report.subtasks > 0)
    gains.push(tp(report.subtasks, '{count} subtask comes along.', '{count} subtasks come along.'))
  if (report.labels_created > 0)
    gains.push(tp(report.labels_created, '{count} label will be created.', '{count} labels will be created.'))
  if (report.fields_created > 0)
    gains.push(
      tp(report.fields_created, '{count} custom field will be created.', '{count} custom fields will be created.'),
    )
  if (report.assignees.length)
    losses.push(t('Unassigned, as they cannot open that project: {names}.', { names: report.assignees.join(', ') }))
  if (report.fields.length)
    losses.push(
      t('Some values will be removed from these custom fields: {names}.', { names: report.fields.join(', ') }),
    )
  if (report.labels_dropped > 0)
    losses.push(tp(report.labels_dropped, '{count} label is removed.', '{count} labels are removed.'))
  if (report.milestones > 0)
    losses.push(tp(report.milestones, '{count} task leaves its milestone.', '{count} tasks leave their milestones.'))
  if (report.sprints > 0)
    losses.push(tp(report.sprints, '{count} task leaves its sprint.', '{count} tasks leave their sprints.'))
  if (report.parents > 0)
    losses.push(tp(report.parents, '{count} task is no longer a subtask.', '{count} tasks are no longer subtasks.'))
  if (report.dependencies > 0)
    losses.push(tp(report.dependencies, '{count} dependency link is removed.', '{count} dependency links are removed.'))
  return { gains, losses }
}
