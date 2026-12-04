export type FieldKind = 'text' | 'number' | 'date' | 'single_select' | 'multi_select' | 'checkbox' | 'url'

// A type alias rather than an interface, so that a list of options is accepted as JSON.
export type FieldOption = {
  id: string
  name: string
  color: string
}

export interface CustomField {
  id: string
  project_id: string
  name: string
  kind: FieldKind
  options: FieldOption[]
  show_on_card: boolean
  position: number
}

export type FieldValue = string | number | boolean | string[]
/** The values of one task, by field id. A field without an entry is empty. */
export type TaskFieldValues = Record<string, FieldValue>

export interface ProjectFields {
  fields: CustomField[]
  /** By task id. Tasks without any value are absent. */
  values: Record<string, TaskFieldValues>
}
