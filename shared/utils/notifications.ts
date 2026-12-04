import type { NotificationType } from '../constants'
import type { Notification } from '../types/models'

type Data = Record<string, string | number | undefined>

/** One wording for the inbox and for email digests. */
export function describeNotification(item: Pick<Notification, 'type' | 'data'>) {
  const data = (item.data ?? {}) as Data
  const who = data.actor || 'Someone'
  const task = data.number ? `${data.key}-${String(data.number).padStart(3, '0')}` : 'a task'
  const change = String(data.change ?? 'details')
  const text: Record<NotificationType, string> = {
    task_assigned: `${who} assigned ${task} to you`,
    task_mentioned: `${who} mentioned you on ${task}`,
    comment_added: `${who} commented on ${task}`,
    status_changed: `${who} moved ${task} to ${data.column ?? 'another column'}`,
    workspace_invitation: `${who} invited you to ${data.workspace ?? 'a workspace'}`,
    deadline_upcoming: `${task} is due soon`,
    task_overdue: `${task} is overdue`,
    sprint_update: `${data.sprint ?? 'A sprint'} was ${data.event ?? 'updated'}`,
    task_updated:
      change === 'archived' || change === 'restored'
        ? `${who} ${change} ${task}`
        : `${who} changed the ${change} of ${task}`,
  }
  return { headline: text[item.type], detail: String(data.title ?? data.project ?? '') }
}

export function notificationPath(item: Pick<Notification, 'type' | 'project_id' | 'task_id'>) {
  if (item.task_id && item.project_id) return `/p/${item.project_id}/board?task=${item.task_id}`
  if (item.project_id) return `/p/${item.project_id}/${item.type === 'sprint_update' ? 'backlog' : 'board'}`
  return '/inbox'
}
