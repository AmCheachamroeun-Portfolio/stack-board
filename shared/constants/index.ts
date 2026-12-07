import { msg } from '../utils/i18n'
import type { Database } from '../types/database.types'

type Enums = Database['public']['Enums']
export type Priority = Enums['task_priority']
export type TaskType = Enums['task_type']
export type Role = Enums['workspace_role']
export type ColumnCategory = Enums['column_category']
export type Visibility = Enums['project_visibility']
export type NotificationType = Enums['notification_type']

export const PRIORITIES: { value: Priority; label: string; rank: number }[] = [
  { value: 'urgent', label: msg('Urgent'), rank: 4 },
  { value: 'high', label: msg('High'), rank: 3 },
  { value: 'medium', label: msg('Medium'), rank: 2 },
  { value: 'low', label: msg('Low'), rank: 1 },
  { value: 'none', label: msg('No priority'), rank: 0 },
]

export const TASK_TYPES: { value: TaskType; label: string }[] = [
  { value: 'task', label: msg('Task') },
  { value: 'bug', label: msg('Bug') },
  { value: 'story', label: msg('Story') },
  { value: 'feature', label: msg('Feature') },
  { value: 'epic', label: msg('Epic') },
  { value: 'improvement', label: msg('Improvement') },
]

/** A judgement a project manager records by hand. Progress is counted from tasks and shown separately. */
export const PROJECT_HEALTH = [
  { value: 'on_track', label: msg('On track') },
  { value: 'at_risk', label: msg('At risk') },
  { value: 'off_track', label: msg('Off track') },
  { value: 'on_hold', label: msg('On hold') },
  { value: 'completed', label: msg('Completed') },
] as const
export type ProjectHealth = (typeof PROJECT_HEALTH)[number]['value']

export const ROLE_LABELS: Record<Role, string> = {
  owner: msg('Owner'),
  admin: msg('Admin'),
  member: msg('Member'),
  viewer: msg('Viewer'),
}

export const CATEGORY_LABELS: Record<ColumnCategory, string> = {
  backlog: msg('Backlog'),
  unstarted: msg('Not started'),
  started: msg('In progress'),
  completed: msg('Done'),
}

export const COLORS = ['viridian', 'sky', 'violet', 'pink', 'red', 'orange', 'amber', 'slate'] as const
export type ColorName = (typeof COLORS)[number]

export const ENTITY_ICONS = [
  'layers',
  'rocket',
  'smartphone',
  'globe',
  'code',
  'pen-tool',
  'megaphone',
  'book-open',
  'briefcase',
  'flask',
  'users',
  'lock',
] as const

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024
export const MAX_AVATAR_BYTES = 2 * 1024 * 1024
export const ATTACHMENT_TYPES: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'application/pdf': 'pdf',
  'text/plain': 'txt',
  'text/csv': 'csv',
  'text/markdown': 'md',
  'application/zip': 'zip',
  'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
}
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp']
