export interface TimeEntry {
  id: string
  task_id: string
  project_id: string
  user_id: string | null
  full_name: string | null
  work_date: string
  /** Null while the timer is running. */
  duration_seconds: number | null
  description: string
  source: 'manual' | 'timer'
  started_at: string | null
  created_at: string
}

export interface ActiveTimer {
  id: string
  task_id: string
  project_id: string
  started_at: string
  /** Null when the project can no longer be opened; the timer can still be stopped. */
  task_number: number | null
  task_title: string | null
  project_key: string | null
}

export interface TaskTime {
  total_seconds: number
  /** All entries on the task; `entries` holds the most recent. Absent before the time totals migration. */
  entry_count?: number
  people: { user_id: string | null; full_name: string | null; seconds: number }[]
  entries: Omit<TimeEntry, 'task_id' | 'project_id'>[]
}

export type MyTimeEntry = Omit<TimeEntry, 'user_id' | 'full_name'> & {
  task_number: number
  task_title: string
  project_key: string
  project_name: string
}

export interface MyTimeReport {
  entry_count: number | null
  running_day: string | null
  running_id: string | null
  days: Record<string, number>
  projects: { id: string; name: string; seconds: number }[]
  entries: MyTimeEntry[]
}

export interface ProjectTime {
  total_seconds: number
  /** All tasks with time in the period; `tasks` holds the largest. Absent before the time totals migration. */
  task_count?: number
  people: { user_id: string | null; full_name: string | null; seconds: number }[]
  tasks: {
    task_id: string
    number: number
    title: string
    estimate_hours: number | null
    seconds: number
    total_seconds: number
  }[]
  estimated_hours: number
  spent_on_estimated: number
}
