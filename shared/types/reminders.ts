export type ReminderKind = 'at' | 'before_due'

export interface ReminderInput {
  id?: string
  kind: ReminderKind
  /** For 'at': the instant, as an ISO string. */
  at?: string
  /** For 'before_due'. */
  daysBefore?: number
  time?: string
  timezone?: string
  note: string
}

export interface MyReminder {
  id: string
  task_id: string
  project_id: string
  kind: ReminderKind
  remind_at: string | null
  days_before: number | null
  note: string
  title: string
  number: number
  project_key: string
}
