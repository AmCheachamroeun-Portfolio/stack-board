import type { ColumnCategory, Priority, ProjectHealth, Role, TaskType, Visibility } from '../constants'
import type { Database, Json } from './database.types'

type Row<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row']

export type Profile = Row<'profiles'>
export type Workspace = Row<'workspaces'> & { role: Role }
export type Preferences = Row<'user_preferences'>
export type NotificationPreferences = Row<'notification_preferences'>
export type Column = Row<'board_columns'>
export type Label = Row<'labels'>
export type Sprint = Row<'sprints'>
export type Milestone = Row<'milestones'>
export type ChecklistItem = Row<'checklist_items'>
export type Comment = Row<'comments'>
export type Attachment = Row<'attachments'>
export type Activity = Row<'activity_logs'>
export type Notification = Row<'notifications'>
export type Invitation = Omit<Row<'workspace_invitations'>, 'token_hash' | 'updated_at'>

export interface AppContext {
  profile: Profile
  preferences: Preferences | null
  notification_preferences: NotificationPreferences | null
  workspaces: Workspace[]
}

export interface Member {
  user_id: string
  role: Role
  full_name: string
  email: string
  avatar_path: string | null
  explicit?: boolean
  joined_at?: string
}

export interface ProjectSummary {
  id: string
  workspace_id: string
  name: string
  key: string
  description: string
  icon: string
  color: string
  visibility: Visibility
  owner_id: string | null
  start_date: string | null
  due_date: string | null
  sprints_enabled: boolean
  archived_at: string | null
  is_favorite: boolean
  task_count: number
  completed_count: number
  /** Recorded by a person. Absent until the database has the project list health migration. */
  health?: ProjectHealth | null
  health_updated_at?: string | null
}

export interface TaskCard {
  id: string
  project_id: string
  number: number
  title: string
  column_id: string
  position: number
  priority: Priority
  type: TaskType
  reporter_id: string | null
  start_date: string | null
  due_date: string | null
  estimate_hours: number | null
  story_points: number | null
  sprint_id: string | null
  /** Absent until the database has the milestones migration. */
  milestone_id?: string | null
  parent_task_id: string | null
  completed_at: string | null
  archived_at: string | null
  version: number
  created_at: string
  updated_at: string
  assignee_ids: string[]
  label_ids: string[]
  checklist_total: number
  checklist_done: number
  comment_count: number
  attachment_count: number
  blocked_by: number
}

export interface Board {
  project: Row<'projects'>
  can_edit: boolean
  can_manage: boolean
  columns: Column[]
  tasks: TaskCard[]
  labels: Label[]
  sprints: Sprint[]
  members: Member[]
  /** Absent until the database has the development-links migration. */
  repositories?: Repository[]
  /** Absent until the database has the milestones migration. */
  milestones?: Milestone[]
}

export type Repository = Pick<Row<'project_repositories'>, 'id' | 'url' | 'repo_owner' | 'repo_name'>
export type DevelopmentLink = Row<'development_links'>
export type TaskTemplate = Row<'task_templates'>
export type ProjectGoal = Row<'project_goals'> & {
  progress: number | null
  tasks: { id: string; number: number; title: string }[]
  milestones: { id: string; name: string }[]
}

export interface TaskDetail extends TaskCard {
  description: Json | null
  content_version: number
  created_by: string | null
  checklist: ChecklistItem[]
  comments: Comment[]
  attachments: Attachment[]
  dependencies: { blocking_task_id: string; blocked_task_id: string }[]
  activity: Activity[]
  /** Absent until the database has the development-links migration. */
  development_links?: DevelopmentLink[]
  /** Who follows the task. Absent until the database has the followers migration. */
  followers?: string[]
  /** Absent until the database has the repeating-tasks migration. */
  recurrence?: { frequency: Frequency; timezone: string; next_task_id: string | null; spent: boolean } | null
}

export type Frequency = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface TaskSummary {
  id: string
  number: number
  title: string
  priority: Priority
  type: TaskType
  due_date: string | null
  completed_at: string | null
  project_id: string
  project_name: string
  project_key: string
  project_color: string
  column_name: string
}

export interface HomeData {
  tasks: TaskSummary[]
  recent_projects: { id: string; name: string; key: string; icon: string; color: string; visited_at: string }[]
  activity: {
    id: number
    action: string
    meta: Record<string, unknown>
    created_at: string
    task_id: string | null
    project_id: string | null
    actor_name: string | null
    avatar_path: string | null
  }[]
}

export interface Analytics {
  total: number
  completed: number
  overdue: number
  by_status: { name: string; color: string; count: number }[]
  by_priority: Partial<Record<Priority, number>>
  workload: { user_id: string; full_name: string; open: number; points: number }[]
  trend: { week: string; completed: number; created: number }[]
}

export interface BurndownPoint {
  day: string
  remaining_points: number
  remaining_count: number
  scope_points: number
  scope_count?: number
}

export interface SearchResults {
  tasks: TaskSummary[]
  projects: { id: string; name: string; key: string; icon: string; color: string }[]
  members: { id: string; full_name: string; email: string; avatar_path: string | null }[]
}

export type ColumnPatch = Partial<Pick<Column, 'name' | 'color' | 'wip_limit'> & { category: ColumnCategory }>
