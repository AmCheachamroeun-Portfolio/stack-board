import { PRIORITIES, type Priority } from '../constants'
import type { ActionType, AutomationRun, RuleAction, TriggerConfig, TriggerType } from '../types/automation'
import { msg, t } from './i18n'

export const MAX_RULES = 20
export const MAX_ACTIONS = 5
export const MAX_MESSAGE = 200

export const TRIGGERS: Record<TriggerType, string> = {
  task_created: msg('A task is created'),
  status_changed: msg('A task changes column'),
  priority_changed: msg('A task’s priority changes'),
  assignee_changed: msg('A task’s assignees change'),
  due_date_reached: msg('A task’s due date arrives'),
}

/** Which narrowing each trigger accepts. The database refuses anything else. */
export const CONDITIONS: Record<TriggerType, (keyof TriggerConfig)[]> = {
  task_created: ['column', 'priority'],
  status_changed: ['column'],
  priority_changed: ['priority'],
  assignee_changed: ['user'],
  due_date_reached: [],
}

export const ACTIONS: Record<ActionType, string> = {
  move: msg('Move to a column'),
  priority: msg('Set the priority'),
  assign: msg('Assign someone'),
  add_label: msg('Add a label'),
  remove_label: msg('Remove a label'),
  notify: msg('Send an in-app notification'),
}

export const RECIPIENTS = [
  ['assignees', msg('The assignees')],
  ['reporter', msg('The reporter')],
  ['owner', msg('The project owner')],
] as const

export const RUN_STATUS: Record<AutomationRun['status'], string> = {
  success: msg('Done'),
  skipped: msg('Skipped'),
  failed: msg('Failed'),
}

/** The notes the database writes against a run. Listed so that they can be translated; others pass through. */
export const RUN_NOTES = [
  msg('Nothing needed changing'),
  msg('The person who saved this rule can no longer manage the project. Save it again to resume.'),
  msg('An action could not be completed'),
  msg('The column in this rule no longer exists'),
  msg('The label in this rule no longer exists'),
  msg('The person in this rule can no longer access the project'),
]

export interface Names {
  columns: { id: string; name: string }[]
  labels: { id: string; name: string }[]
  members: { user_id: string; full_name: string }[]
}

const column = (names: Names, id: string) => names.columns.find((c) => c.id === id)?.name ?? t('a deleted column')
const label = (names: Names, id: string) => names.labels.find((l) => l.id === id)?.name ?? t('a deleted label')
const person = (names: Names, id: string) =>
  names.members.find((m) => m.user_id === id)?.full_name ?? t('someone without access')
const priority = (value: Priority) => t(PRIORITIES.find((p) => p.value === value)?.label ?? value)

export function describeTrigger(type: TriggerType, config: TriggerConfig, names: Names) {
  const conditions = [
    config.column && t('column is {name}', { name: column(names, config.column) }),
    config.priority && t('priority is {name}', { name: priority(config.priority) }),
    config.user && t('{name} is assigned', { name: person(names, config.user) }),
  ].filter(Boolean)
  return [t(TRIGGERS[type]), ...conditions].join(' · ')
}

export function describeAction(action: RuleAction, names: Names) {
  switch (action.type) {
    case 'move':
      return t('Move to {name}', { name: column(names, action.column) })
    case 'priority':
      return t('Set priority to {name}', { name: priority(action.priority) })
    case 'assign':
      return t('Assign {name}', { name: person(names, action.user) })
    case 'add_label':
      return t('Add the label {name}', { name: label(names, action.label) })
    case 'remove_label':
      return t('Remove the label {name}', { name: label(names, action.label) })
    case 'notify': {
      const group = RECIPIENTS.find(([value]) => value === action.to)
      return t('Notify {name}', { name: group ? t(group[1]).toLowerCase() : person(names, action.to) })
    }
  }
}

/** An action as the dialog holds it while it is still being filled in. */
export interface ActionDraft {
  type: ActionType
  /** The column, priority, person, label or recipient, according to the type. */
  target: string
  message: string
}

export const toDraft = (action: RuleAction): ActionDraft => ({
  type: action.type,
  target:
    action.type === 'move'
      ? action.column
      : action.type === 'priority'
        ? action.priority
        : action.type === 'assign'
          ? action.user
          : action.type === 'notify'
            ? action.to
            : action.label,
  message: action.type === 'notify' ? action.message : '',
})

export function fromDraft({ type, target, message }: ActionDraft): RuleAction | null {
  if (!target) return null
  switch (type) {
    case 'move':
      return { type, column: target }
    case 'priority':
      return { type, priority: target as Priority }
    case 'assign':
      return { type, user: target }
    case 'add_label':
    case 'remove_label':
      return { type, label: target }
    case 'notify':
      return { type, to: target, message: message.trim().slice(0, MAX_MESSAGE) }
  }
}
