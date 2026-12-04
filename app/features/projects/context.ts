import type { InjectionKey } from 'vue'
import type { Board, TaskCard } from '#shared/types/models'
import { filterTasks, sortTasks, type subtaskProgress } from '#shared/utils/tasks'
import type { useTaskMutations } from '~/features/tasks/mutations'

export interface ProjectContext {
  projectId: Ref<string>
  board: Ref<Board>
  /** Tasks after the shared filters and sort, used by every view. */
  visible: ComputedRef<TaskCard[]>
  tasks: ReturnType<typeof useTaskMutations>
  online: Ref<string[]>
  subtasks: ComputedRef<ReturnType<typeof subtaskProgress>>
}

export const projectContextKey: InjectionKey<ProjectContext> = Symbol('project')

export function createVisibleTasks(projectId: Ref<string>, board: Ref<Board | undefined>) {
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
  return computed(() => {
    if (!board.value) return []
    const view = ui.view(projectId.value)
    const filtered = filterTasks(board.value.tasks, view.filters, board.value.project.key)
    return sortTasks(filtered, view.sort, board.value.milestones)
  })
}

export function useProjectContext() {
  const context = inject(projectContextKey)
  if (!context) throw new Error('Project context is only available inside a project page')
  return context
}
