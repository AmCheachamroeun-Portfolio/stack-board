import { PROJECT_HEALTH } from '#shared/constants'

const healthLabel = (value: string) => PROJECT_HEALTH.find((h) => h.value === value)?.label ?? value

/** Human wording for activity records written by database triggers. */
export function activityText(action: string, input: unknown) {
  const meta = (input ?? {}) as Record<string, unknown>
  const value = (key: string) => String(meta[key] ?? '')
  const task = meta.number ? `${value('key')}-${value('number').padStart(3, '0')}` : ''
  const phrases: Record<string, string> = {
    'project.created': `created the project ${value('project')}`,
    'task.created': `created ${task}`,
    'task.deleted': `deleted ${task} “${value('title')}”`,
    'task.moved': `moved ${task} to ${value('column')}`,
    'task.archived': `archived ${task}`,
    'task.restored': `restored ${task}`,
    'task.updated': `changed the ${(meta.fields as string[] | undefined)?.join(', ')} of ${task}`,
    'task.assigned': `assigned ${value('assignee')} to ${task}`,
    'task.unassigned': `unassigned ${value('assignee')} from ${task}`,
    'comment.added': `commented${task ? ` on ${task}` : ''}`,
    'attachment.added': `attached ${value('file')}`,
    'attachment.removed': `removed ${value('file')}`,
    'link.added': `linked ${value('link')}${task ? ` to ${task}` : ''}`,
    'link.removed': `unlinked ${value('link')}${task ? ` from ${task}` : ''}`,
    'sprint.started': `started ${value('sprint')}`,
    'sprint.completed': `completed ${value('sprint')}`,
    'project.health': meta.health ? `marked the project ${healthLabel(value('health'))}` : 'cleared the project status',
    'milestone.created': `added the milestone ${value('milestone')}`,
    'milestone.updated': `changed the ${(meta.fields as string[] | undefined)?.join(', ')} of the milestone ${value('milestone')}`,
    'milestone.completed': `completed the milestone ${value('milestone')}`,
    'milestone.reopened': `reopened the milestone ${value('milestone')}`,
    'milestone.archived': `archived the milestone ${value('milestone')}`,
    'milestone.restored': `restored the milestone ${value('milestone')}`,
    'milestone.deleted': `deleted the milestone ${value('milestone')}`,
  }
  return phrases[action] ?? action
}
