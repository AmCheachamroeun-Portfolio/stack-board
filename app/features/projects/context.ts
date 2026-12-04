import type { InjectionKey } from 'vue'
import type { ProjectFields } from '#shared/types/fields'
import type { Board, TaskCard } from '#shared/types/models'
import { filterChoices, NO_FIELDS } from '#shared/utils/fields'
import { filterTasks, sortTasks, type subtaskProgress } from '#shared/utils/tasks'
import type { useTaskMutations } from '~/features/tasks/mutations'

export interface ProjectContext {
  projectId: Ref<string>
  board: Ref<Board>
  /** Tasks after the shared filters and sort, used by every view. */
  visible: ComputedRef<TaskCard[]>
  /** Custom field definitions and values. Empty while loading, or before the database has them. */
  fields: ComputedRef<ProjectFields>
  tasks: ReturnType<typeof useTaskMutations>
  online: Ref<string[]>
  subtasks: ComputedRef<ReturnType<typeof subtaskProgress>>
}

export const projectContextKey: InjectionKey<ProjectContext> = Symbol('project')

export function createVisibleTasks(
  projectId: Ref<string>,
  board: Ref<Board | undefined>,
  fields: Ref<ProjectFields>,
) {
  const ui = useUiStore()
  // A saved view or an older tab can still point at a milestone that has been deleted. Left alone, such a
  // filter would hide every task with nothing on screen to explain why.
  watchEffect(() => {
    const milestones = board.value?.milestones
    if (!milestones) return
    const { filters } = ui.view(projectId.value)
    if (filters.milestone && filters.milestone !== 'none' && !milestones.some((m) => m.id === filters.milestone))
      filters.milestone = null
  })
  // The same for custom fields and their options, once the project's fields have actually arrived.
  watchEffect(() => {
    if (fields.value === NO_FIELDS) return
    const view = ui.view(projectId.value)
    const live = view.filters.fields.filter((filter) => {
      const [id, choice] = filter.split('=')
      const field = fields.value.fields.find((f) => f.id === id)
      return !!field && !!choice && filterChoices(field).some((c) => c.id === choice)
    })
    if (live.length !== view.filters.fields.length) view.filters.fields = live
    if (view.sort.startsWith('field:') && !fields.value.fields.some((f) => `field:${f.id}` === view.sort))
      view.sort = 'manual'
  })
  return computed(() => {
    if (!board.value) return []
    const view = ui.view(projectId.value)
    const filtered = filterTasks(board.value.tasks, view.filters, board.value.project.key, fields.value)
    return sortTasks(filtered, view.sort, board.value.milestones, fields.value)
  })
}

export function useProjectContext() {
  const context = inject(projectContextKey)
  if (!context) throw new Error('Project context is only available inside a project page')
  return context
}
