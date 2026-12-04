import type { NotificationType } from '../constants'
import type { Notification } from '../types/models'
import { msg, t as defaultTranslate, type Translate } from './i18n'

type Data = Record<string, string | number | undefined>

/** What a change notice can name. Written by the database in English, shown in the reader's language. */
export const CHANGE_NAMES = [msg('details'), msg('due date'), msg('priority'), msg('due date and priority')]
/** What a sprint notice can report. */
export const SPRINT_EVENTS = [msg('updated'), msg('started'), msg('completed')]

/** One wording for the inbox and for email digests. */
export function describeNotification(item: Pick<Notification, 'type' | 'data'>, t: Translate = defaultTranslate) {
  const data = (item.data ?? {}) as Data
  const who = String(data.actor || t('Someone'))
  const task = data.number ? `${data.key}-${String(data.number).padStart(3, '0')}` : t('a task')
  const change = String(data.change ?? 'details')
  const params = { who, task }
  const text: Record<NotificationType, string> = {
    task_assigned: t('{who} assigned {task} to you', params),
    task_mentioned: t('{who} mentioned you on {task}', params),
    comment_added: t('{who} commented on {task}', params),
    status_changed: t('{who} moved {task} to {column}', {
      ...params,
      column: String(data.column ?? t('another column')),
    }),
    workspace_invitation: t('{who} invited you to {workspace}', {
      who,
      workspace: String(data.workspace ?? t('a workspace')),
    }),
    deadline_upcoming: t('{task} is due soon', params),
    task_overdue: t('{task} is overdue', params),
    sprint_update: t('{sprint} was {event}', {
      sprint: String(data.sprint ?? t('A sprint')),
      event: t(String(data.event ?? 'updated')),
    }),
    task_updated:
      change === 'archived'
        ? t('{who} archived {task}', params)
        : change === 'restored'
          ? t('{who} restored {task}', params)
          : t('{who} changed the {change} of {task}', { ...params, change: t(change) }),
    task_reminder: t('Reminder about {task}', params),
    approval_requested: t('{who} asked you to approve {task}', params),
    approval_decided: data.outcome === 'rejected' ? t('{task} was rejected', params) : t('{task} was approved', params),
    automation: t('Automation “{rule}” on {task}', { task, rule: String(data.rule ?? '') }),
  }
  // The words someone chose to send come before the task's title.
  const message = item.type === 'task_reminder' ? data.note : item.type === 'automation' ? data.message : undefined
  const title = String(data.title ?? data.project ?? '')
  return { headline: text[item.type], detail: message ? [String(message), title].filter(Boolean).join(' · ') : title }
}

export function notificationPath(item: Pick<Notification, 'type' | 'project_id' | 'task_id'>) {
  if (item.task_id && item.project_id) return `/p/${item.project_id}/board?task=${item.task_id}`
  if (item.project_id) return `/p/${item.project_id}/${item.type === 'sprint_update' ? 'backlog' : 'board'}`
  return '/inbox'
}
