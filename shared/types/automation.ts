import type { Priority } from '../constants'

export type TriggerType =
  | 'task_created'
  | 'status_changed'
  | 'priority_changed'
  | 'assignee_changed'
  | 'due_date_reached'

export interface TriggerConfig {
  column?: string
  priority?: Priority
  user?: string
}

export type RuleAction =
  | { type: 'move'; column: string }
  | { type: 'priority'; priority: Priority }
  | { type: 'assign'; user: string }
  | { type: 'add_label'; label: string }
  | { type: 'remove_label'; label: string }
  | { type: 'notify'; to: string; message: string }
export type ActionType = RuleAction['type']

export interface RuleInput {
  name: string
  enabled: boolean
  trigger_type: TriggerType
  trigger_config: TriggerConfig
  actions: RuleAction[]
}

export interface AutomationRule extends RuleInput {
  id: string
  project_id: string
  timezone: string
  created_by: string | null
  updated_at: string
}

export interface AutomationRun {
  id: number
  task_id: string | null
  status: 'success' | 'skipped' | 'failed'
  detail: string
  created_at: string
}
