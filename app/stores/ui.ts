import { defineStore } from 'pinia'
import { useLocalStorage } from '@vueuse/core'
import { emptyFilters, type GroupKey, type SortKey, type TaskFilters } from '#shared/utils/tasks'

interface ViewState {
  filters: TaskFilters
  sort: SortKey
  group: GroupKey
}

/** Client-only state. Server data lives in TanStack Query. */
export const useUiStore = defineStore('ui', () => {
  const workspaceId = useLocalStorage<string | null>('sb-workspace', null, {
    serializer: { read: (v) => v || null, write: (v) => v ?? '' },
  })
  const sidebarCollapsed = useLocalStorage('sb-sidebar-collapsed', false)
  const collapsedColumns = useLocalStorage<string[]>('sb-collapsed-columns', [])
  const views = ref<Record<string, ViewState>>({})
  const mobileNav = ref(false)
  const palette = ref(false)
  const newProject = ref(false)
  const newWorkspace = ref(false)
  /** Set to open the quick task composer; column preselects a destination. */
  const composer = ref<{ columnId?: string; dueDate?: string } | null>(null)
  /** The task being saved as a template, while that dialog is open. */
  const templateSource = ref<{ taskId: string; title: string } | null>(null)

  /** Tasks being moved to another project, while that dialog is open. */
  const moveSource = ref<{ ids: string[]; label: string } | null>(null)

  function view(projectId: string) {
    views.value[projectId] ??= { filters: emptyFilters(), sort: 'manual', group: 'none' }
    return views.value[projectId]!
  }
  function toggleColumn(id: string) {
    collapsedColumns.value = collapsedColumns.value.includes(id)
      ? collapsedColumns.value.filter((x) => x !== id)
      : [...collapsedColumns.value, id]
  }

  return {
    workspaceId,
    sidebarCollapsed,
    collapsedColumns,
    mobileNav,
    palette,
    newProject,
    newWorkspace,
    composer,
    templateSource,
    moveSource,
    view,
    toggleColumn,
  }
})
