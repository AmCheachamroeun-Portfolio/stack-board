<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { X } from '@lucide/vue'
import type { TaskDetail } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { queryKeys } from '~/features/queryKeys'
import { useRelatedTaskSearch } from '~/features/tasks/relatedSearch'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskDetail; focus?: boolean }>()
const { board } = useProjectContext()
const panel = useTaskPanel()
const db = useDb()
const client = useQueryClient()
const { announce } = useProjectChannel()
const subtasks = computed(() => board.value.tasks.filter((task) => task.parent_task_id === props.task.id))
const choices = [
  { value: 'blocked-by', label: 'Blocked by' },
  { value: 'blocks', label: 'Blocks' },
  { value: 'relates', label: 'Relates to' },
  { value: 'duplicates', label: 'Duplicates' },
  { value: 'duplicated-by', label: 'Duplicated by' },
] as const
const relation = ref<(typeof choices)[number]['value']>('blocked-by')
const advanced = ref(false)
const quickBlocker = ref('')
const search = ref('')
const target = ref('')
const blocks = computed(() => relation.value === 'blocks' || relation.value === 'blocked-by')
const canAdd = computed(() => !props.focus && board.value.can_edit && !props.task.archived_at)
const links = useQuery({
  queryKey: computed(() => queryKeys.taskRelationships.of(props.task.id)),
  enabled: computed(() => !props.focus && !props.task.archived_at),
  refetchOnMount: 'always',
  queryFn: ({ signal }) => unwrap(db.rpc('get_task_relationships', { p_task: props.task.id }).abortSignal(signal)),
})
const candidates = useRelatedTaskSearch(
  computed(() => props.task.id),
  search,
  computed(() => canAdd.value && advanced.value),
  blocks,
)
const quickCandidates = computed(() => {
  const linked = new Set(
    props.task.dependencies.map((edge) =>
      edge.blocking_task_id === props.task.id ? edge.blocked_task_id : edge.blocking_task_id,
    ),
  )
  return board.value.tasks.filter((task) => task.id !== props.task.id && !linked.has(task.id))
})
watch([search, relation], () => {
  target.value = ''
})
watch(
  () => props.task.id,
  () => {
    search.value = ''
    target.value = ''
    advanced.value = false
  },
)
const save = useMutation({
  mutationFn: (value: {
    source: string
    target: string
    kind: 'blocks' | 'relates' | 'duplicates'
    enabled: boolean
    project: string
  }) =>
    check(
      db.rpc('set_task_relationship', {
        p_source: value.source,
        p_target: value.target,
        p_kind: value.kind,
        p_enabled: value.enabled,
      }),
    ),
  onSuccess: (_data, value) => {
    for (const id of [value.source, value.target]) {
      void client.invalidateQueries({ queryKey: queryKeys.taskRelationships.of(id) })
      void client.invalidateQueries({ queryKey: queryKeys.task.of(id) })
    }
    // Only send the task IDs that are known to belong to this project.
    const localIds = [value.source, value.target].filter((id) => board.value.tasks.some((task) => task.id === id))
    if (board.value.project.id === value.project && localIds.length) announce(value.project, localIds)
    if (value.kind === 'blocks') {
      void client.invalidateQueries({ queryKey: queryKeys.board.of(value.project) })
      void client.invalidateQueries({ queryKey: queryKeys.dependencies.of(value.project) })
    }
  },
})
watch(quickBlocker, (id) => {
  if (!id) return
  quickBlocker.value = ''
  if (!canAdd.value || save.isPending.value || !quickCandidates.value.some((task) => task.id === id)) return
  save.mutate({ source: id, target: props.task.id, kind: 'blocks', enabled: true, project: props.task.project_id })
})
function add() {
  const id = props.task.id
  const selected = target.value
  if (
    !canAdd.value ||
    !candidates.ready.value ||
    !selected ||
    save.isPending.value ||
    !candidates.data.value?.some((item) => item.id === selected)
  )
    return
  const choice = relation.value
  const reversed = choice === 'blocked-by' || choice === 'duplicated-by'
  save.mutate(
    {
      source: reversed ? selected : id,
      target: reversed ? id : selected,
      kind:
        choice === 'relates'
          ? 'relates'
          : choice === 'duplicates' || choice === 'duplicated-by'
            ? 'duplicates'
            : 'blocks',
      enabled: true,
      project: props.task.project_id,
    },
    {
      onSuccess: () => {
        if (props.task.id === id && target.value === selected) target.value = ''
      },
    },
  )
}
function label(kind: 'blocks' | 'relates' | 'duplicates', incoming: boolean) {
  if (kind === 'relates') return t('Relates to')
  if (kind === 'duplicates') return incoming ? t('Duplicated by') : t('Duplicates')
  return incoming ? t('Blocked by') : t('Blocks')
}
</script>

<template>
  <section aria-labelledby="subtask-heading">
    <h3 id="subtask-heading" class="text-xs font-semibold">
      {{ task.type === 'epic' ? t('Tasks in this epic') : t('Subtasks') }}
    </h3>
    <ul class="mt-1">
      <li v-for="sub in subtasks" :key="sub.id">
        <button
          type="button"
          class="flex w-full items-center gap-2 rounded-md px-1.5 py-1 text-left hover:bg-hover"
          @click="panel.open(sub.id)"
        >
          <TypeIcon :type="sub.type" /><span class="text-xs text-subtle tabular-nums">{{
            taskKey(board.project.key, sub.number)
          }}</span>
          <span class="min-w-0 flex-1 truncate" :class="sub.completed_at && 'text-subtle line-through'">{{
            sub.title
          }}</span>
          <AvatarStack :ids="sub.assignee_ids" :members="board.members" :size="18" />
        </button>
      </li>
    </ul>
    <QuickAdd
      v-if="board.can_edit"
      :parent-id="task.id"
      :sprint-id="task.sprint_id ?? undefined"
      :label="t('Add subtask')"
    />
  </section>
  <section v-if="!focus && !task.archived_at" aria-labelledby="relationship-heading" class="space-y-2">
    <h3 id="relationship-heading" class="text-xs font-semibold">{{ t('Task relationships') }}</h3>
    <ErrorState v-if="links.error.value" :error="links.error.value" @retry="links.refetch()" />
    <UiSkeleton v-else-if="links.isPending.value" class="h-6" />
    <ul v-else-if="links.data.value?.length" class="space-y-1">
      <li
        v-for="item in links.data.value"
        :key="`${item.kind}:${item.source_task_id}:${item.target_task_id}`"
        class="flex flex-wrap items-center gap-x-2"
      >
        <span class="text-xs text-subtle">{{ label(item.kind, item.target_task_id === task.id) }}</span>
        <NuxtLink
          class="min-w-0 flex-1 break-words rounded-md px-1.5 py-1 hover:bg-hover"
          :class="item.completed_at && 'text-subtle line-through'"
          :to="item.project_id === task.project_id ? { query: { ...$route.query, task: item.id } } : `/t/${item.id}`"
          >{{ taskKey(item.project_key, item.number) }} {{ item.title }}</NuxtLink
        >
        <UiButton
          v-if="item.can_remove"
          variant="ghost"
          size="icon-sm"
          :disabled="save.isPending.value"
          :aria-label="
            item.kind === 'blocks'
              ? t('Remove dependency on {name}', { name: item.title })
              : t('Remove relationship with {name}', { name: item.title })
          "
          @click="
            save.mutate({
              source: item.source_task_id,
              target: item.target_task_id,
              kind: item.kind,
              enabled: false,
              project: task.project_id,
            })
          "
          ><X
        /></UiButton>
      </li>
    </ul>
    <p v-else class="text-xs text-subtle">{{ t('None.') }}</p>
    <div v-if="canAdd" class="flex flex-wrap gap-2">
      <UiSelect
        v-if="quickCandidates.length"
        v-model="quickBlocker"
        class="min-w-32 flex-1"
        :disabled="save.isPending.value"
        :aria-label="t('Add a blocking task')"
      >
        <option value="">{{ t('Add “blocked by”…') }}</option>
        <option v-for="item in quickCandidates" :key="item.id" :value="item.id">
          {{ taskKey(board.project.key, item.number) }} {{ item.title }}
        </option>
      </UiSelect>
      <UiButton size="sm" variant="ghost" :aria-expanded="advanced" @click="advanced = !advanced">
        {{ t('Search relationships') }}
      </UiButton>
    </div>
    <form v-if="canAdd && advanced" class="space-y-2" @submit.prevent="add">
      <div class="grid gap-2 sm:grid-cols-2">
        <UiSelect v-model="relation" :aria-label="t('Relationship type')">
          <option v-for="choice in choices" :key="choice.value" :value="choice.value">{{ t(choice.label) }}</option>
        </UiSelect>
        <UiInput
          v-model="search"
          type="search"
          maxlength="120"
          :placeholder="t('Find a task by title or key')"
          :aria-label="t('Find a task by title or key')"
        />
      </div>
      <ErrorState
        v-if="candidates.error.value && candidates.ready.value"
        :error="candidates.error.value"
        @retry="candidates.refetch()"
      />
      <div v-else-if="candidates.ready.value && candidates.data.value?.length" class="flex flex-wrap gap-2">
        <UiSelect v-model="target" class="min-w-0 flex-1" :aria-label="t('Choose a task')">
          <option value="">{{ t('Choose a task') }}</option>
          <option v-for="item in candidates.data.value" :key="item.id" :value="item.id">
            {{ taskKey(item.project_key, item.number) }} {{ item.title }}
          </option>
        </UiSelect>
        <UiButton type="submit" size="sm" :disabled="!target" :loading="save.isPending.value">
          {{ t('Add relationship') }}
        </UiButton>
      </div>
      <p v-else-if="candidates.ready.value && candidates.isSuccess.value" class="text-xs text-subtle">
        {{ t('No matching tasks') }}
      </p>
    </form>
  </section>
</template>
