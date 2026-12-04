import type { ColumnCategory, Priority, TaskType } from '../constants'

export interface RoadmapProject {
  id: string
  name: string
  key: string
  color: string
  can_edit: boolean
}

export interface RoadmapTask {
  id: string
  project_id: string
  number: number
  title: string
  priority: Priority
  type: TaskType
  start_date: string | null
  due_date: string | null
  completed_at: string | null
  milestone_id: string | null
  column_id: string
  version: number
  category: ColumnCategory
  column_name: string
  assignee_ids: string[]
}

export interface RoadmapMilestone {
  id: string
  project_id: string
  name: string
  target_date: string | null
  completed_at: string | null
}

export interface Roadmap {
  /** Dated tasks that match; only the first five hundred are sent. */
  total: number
  projects: RoadmapProject[]
  tasks: RoadmapTask[]
  milestones: RoadmapMilestone[]
  members: { user_id: string; full_name: string; avatar_path: string | null }[]
}

export interface RoadmapQuery {
  from: string
  to: string
  projects: string[]
  assignee: string
  priority: Priority | ''
  category: ColumnCategory | ''
  milestone: string
  completed: boolean
}
