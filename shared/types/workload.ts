import type { ColumnCategory, Priority, Role } from '../constants'

/** What `get_workload` returns. */
export interface Workload {
  default: CapacityDefault
  can_configure: boolean
  can_allocate: boolean
  members: WorkloadMember[]
  exceptions: AvailabilityException[]
  /** Absent until the database has the team availability migration, like the three fields after it. */
  holidays?: Holiday[]
  user_id?: string
  can_record_own?: boolean
  /** Every open task in scope, plus tasks finished around the period. */
  tasks: WorkloadTask[]
  /** Time logged in the period, per person and task. */
  time: WorkloadTime[]
  projects: { id: string; name: string; key: string; archived: boolean }[]
  /** For the project in view, or for every project counted. `project_id` arrives with team availability. */
  milestones: { id: string; name: string; project_id?: string }[]
}

export interface CapacityDefault {
  weekly_hours: number
  /** ISO weekdays, 1 for Monday to 7 for Sunday. */
  working_days: number[]
}

export interface WorkloadMember {
  user_id: string
  role: Role
  full_name: string
  avatar_path: string | null
  /** Null when the workspace default applies. */
  weekly_hours: number | null
  working_days: number[] | null
  /** Percentage of capacity reserved for the project in view. */
  allocation: number | null
  /** Sum of the person's allocations across projects the reader can see. */
  allocated_total: number | null
}

export interface AvailabilityException {
  id: string
  user_id: string
  start_date: string
  end_date: string
  hours_per_day: number
  kind?: AvailabilityKind
  created_by?: string | null
}

/** 'adjustment' is hours set by an administrator; the other two can be recorded by the person. */
export type AvailabilityKind = 'leave' | 'unavailable' | 'adjustment'

export interface Holiday {
  id: string
  day: string
  name: string
}

export interface WorkloadTask {
  id: string
  project_id: string
  number: number
  title: string
  priority: Priority
  category: ColumnCategory
  milestone_id: string | null
  start_date: string | null
  due_date: string | null
  estimate_hours: number | null
  completed_at: string | null
  /** Logged by anyone, on any date. */
  tracked_seconds: number
  assignee_ids: string[]
}

export interface WorkloadTime {
  user_id: string
  task_id: string
  seconds: number
  priority: Priority
  category: ColumnCategory
  milestone_id: string | null
}
