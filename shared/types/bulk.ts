import type { Priority, TaskType } from '../constants'
import type { FieldValue } from './fields'

/**
 * Changes applied to many tasks of one project in one transaction. A type alias rather than an interface, so
 * that it can be sent as JSON. `null` clears a value.
 */
export type BulkChanges = {
  column?: string
  priority?: Priority
  type?: TaskType
  assignees_add?: string[]
  assignees_remove?: string[]
  assignees_clear?: boolean
  due_date?: string | null
  labels_add?: string[]
  labels_remove?: string[]
  milestone?: string | null
  sprint?: string | null
  fields?: Record<string, FieldValue | null>
  archive?: boolean
  delete?: boolean
}

export type MoveOptions = {
  /** The source seen by the caller when opening the move dialog. */
  source_project?: string
  /** Make labels the destination does not have yet. */
  create_labels?: boolean
  /** Make custom fields the destination does not have yet. Needs permission to manage it. */
  create_fields?: boolean
}

/** What a move did, or would do. */
export interface MoveReport {
  moved: number
  subtasks: number
  /** Names of people who cannot open the destination. */
  assignees: string[]
  /** Names of custom fields whose values cannot follow. */
  fields: string[]
  labels_created: number
  labels_dropped: number
  fields_created: number
  milestones: number
  sprints: number
  dependencies: number
  parents: number
}
