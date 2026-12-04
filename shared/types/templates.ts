import type { ColorName, ENTITY_ICONS, Visibility } from '../constants'

export interface ProjectTemplate {
  id: string
  name: string
  description: string
  created_by: string | null
  created_at: string
  /** How much the template holds, counted when it was saved. */
  summary: Record<'columns' | 'labels' | 'fields' | 'milestones' | 'task_templates' | 'tasks', number>
  /** What a new project starts with unless the person changes it. */
  defaults: {
    description: string
    icon: (typeof ENTITY_ICONS)[number]
    color: ColorName
    visibility: Visibility
    sprints: boolean
  }
}

export interface SaveTemplateInput {
  projectId: string
  name: string
  description: string
  includeTasks: boolean
  includeDescriptions: boolean
}
