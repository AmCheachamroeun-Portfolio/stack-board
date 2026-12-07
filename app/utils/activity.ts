import { PROJECT_HEALTH } from '#shared/constants'
import { msg, t, tp } from '#shared/utils/i18n'

const healthLabel = (value: string) => t(PROJECT_HEALTH.find((h) => h.value === value)?.label ?? value)

/** Names of changed details, as the database records them. */
export const ACTIVITY_FIELDS = [
  msg('title'),
  msg('description'),
  msg('priority'),
  msg('type'),
  msg('due date'),
  msg('start date'),
  msg('estimate'),
  msg('story points'),
  msg('sprint'),
  msg('milestone'),
  msg('name'),
  msg('target date'),
  msg('custom fields'),
]

/** Human wording for activity records written by database triggers. */
export function activityText(action: string, input: unknown) {
  const meta = (input ?? {}) as Record<string, unknown>
  const value = (key: string) => String(meta[key] ?? '')
  const task = meta.number ? `${value('key')}-${value('number').padStart(3, '0')}` : ''
  const fields = () => ((meta.fields as string[] | undefined) ?? []).map((f) => t(f)).join(', ')
  const milestone = () => ({ milestone: value('milestone') })
  // Worded only when asked for: most records need just one of these.
  const phrases: Record<string, () => string> = {
    'project.created': () => t('created the project {project}', { project: value('project') }),
    'task.created': () => t('created {task}', { task }),
    'task.deleted': () => t('deleted {task} “{title}”', { task, title: value('title') }),
    'task.moved': () => t('moved {task} to {column}', { task, column: value('column') }),
    'task.archived': () => t('archived {task}', { task }),
    'task.restored': () => t('restored {task}', { task }),
    'task.updated': () => t('changed the {fields} of {task}', { fields: fields(), task }),
    'task.assigned': () => t('assigned {assignee} to {task}', { assignee: value('assignee'), task }),
    'task.unassigned': () => t('unassigned {assignee} from {task}', { assignee: value('assignee'), task }),
    'task.project_changed': () =>
      meta.from
        ? t('moved {task} from {from} to {to}', { task, from: value('from'), to: value('to') })
        : t('moved {task} to {to}', { task, to: value('to') }),
    'task.moved_out': () =>
      meta.to
        ? tp(Number(meta.count ?? 0), 'moved {count} task to {to}', 'moved {count} tasks to {to}', { to: value('to') })
        : tp(
            Number(meta.count ?? 0),
            'moved {count} task to another project',
            'moved {count} tasks to another project',
          ),
    'comment.added': () => (task ? t('commented on {task}', { task }) : t('commented')),
    'attachment.added': () => t('attached {file}', { file: value('file') }),
    'attachment.removed': () => t('removed {file}', { file: value('file') }),
    'link.added': () =>
      task ? t('linked {link} to {task}', { link: value('link'), task }) : t('linked {link}', { link: value('link') }),
    'link.removed': () =>
      task
        ? t('unlinked {link} from {task}', { link: value('link'), task })
        : t('unlinked {link}', { link: value('link') }),
    'sprint.started': () => t('started {sprint}', { sprint: value('sprint') }),
    'sprint.completed': () => t('completed {sprint}', { sprint: value('sprint') }),
    'project.health': () =>
      meta.health
        ? t('marked the project {health}', { health: healthLabel(value('health')) })
        : t('cleared the project status'),
    'milestone.created': () => t('added the milestone {milestone}', milestone()),
    'milestone.updated': () =>
      t('changed the {fields} of the milestone {milestone}', { fields: fields(), ...milestone() }),
    'milestone.completed': () => t('completed the milestone {milestone}', milestone()),
    'milestone.reopened': () => t('reopened the milestone {milestone}', milestone()),
    'milestone.archived': () => t('archived the milestone {milestone}', milestone()),
    'milestone.restored': () => t('restored the milestone {milestone}', milestone()),
    'milestone.deleted': () => t('deleted the milestone {milestone}', milestone()),
    'approval.requested': () => t('asked {approvers} to approve {task}', { approvers: value('approvers'), task }),
    'approval.agreed': () => t('gave their approval on {task}', { task }),
    'approval.refused': () => t('declined to approve {task}', { task }),
    'approval.approved': () => t('completed the approval of {task}', { task }),
    'approval.rejected': () => t('closed the approval of {task} as rejected', { task }),
    'approval.cancelled': () => t('withdrew the approval request on {task}', { task }),
    'automation.ran': () => t('ran the automation “{rule}” on {task}', { rule: value('rule'), task }),
  }
  return phrases[action]?.() ?? action
}
