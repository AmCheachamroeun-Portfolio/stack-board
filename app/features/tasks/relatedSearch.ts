import { useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import type { Ref } from 'vue'
import { queryKeys } from '~/features/queryKeys'

export function useRelatedTaskSearch(
  taskId: Ref<string>,
  search: Ref<string>,
  enabled: Ref<boolean>,
  sameProject: Ref<boolean>,
  hasChecklist = false,
) {
  const db = useDb()
  const term = computed(() => search.value.trim())
  const phrase = refDebounced(term, 250)
  const ready = computed(() => enabled.value && !!phrase.value && phrase.value === term.value)
  const query = useQuery({
    queryKey: computed(() =>
      queryKeys.relationshipSearch.of(taskId.value, phrase.value, sameProject.value, hasChecklist),
    ),
    enabled: ready,
    queryFn: ({ queryKey: [, task, query, sameProject, checklist], signal }) =>
      unwrap(
        db
          .rpc('search_relationship_tasks', {
            p_task: task,
            p_query: query,
            p_same_project: sameProject,
            p_has_checklist: checklist,
          })
          .abortSignal(signal),
      ),
  })
  return { ...query, ready }
}
