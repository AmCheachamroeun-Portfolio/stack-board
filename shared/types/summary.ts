import type { Priority } from '../constants'

export interface RecentTask {
  id: string
  number: number
  title: string
  priority: Priority
  due_date: string | null
  completed_at: string | null
  project_id: string
  project_name: string
  project_key: string
  project_color: string
  viewed_at: string
}

export interface SummaryTask {
  id: string
  number: number
  title: string
  priority: Priority
  due_date: string | null
  completed_at: string | null
  project_id: string
  project_name: string
  project_key: string
  project_color: string
}

export interface WeeklySummary {
  completed: { count: number; previous: number; tasks: SummaryTask[] }
  overdue: { count: number; tasks: SummaryTask[] }
  upcoming: { count: number; tasks: SummaryTask[] }
  assigned: { count: number; open: number; tasks: SummaryTask[] }
  time: { seconds: number; previous_seconds: number; days: Record<string, number> }
  projects: {
    id: string
    name: string
    key: string
    color: string
    changes: number
    by_me: number
    completed: number
  }[]
}
