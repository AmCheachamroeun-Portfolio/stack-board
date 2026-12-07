<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import type { Sprint } from '#shared/types/models'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'
import { useBoardSync } from '~/features/tasks/sync'

const props = defineProps<{ sprint: Sprint; canEdit: boolean }>()
const emit = defineEmits<{ close: [] }>()
const db = useDb()
const client = useQueryClient()
const { announce } = useProjectChannel()
const sync = useBoardSync(computed(() => props.sprint.project_id))
const { dateStyle, timeFormat } = usePrefs()
const { confirm } = useConfirm()
const page = ref(0)
const pageSize = 15
const title = ref('')
const draft = ref<{ went_well: string; improve: string; action_notes: string; version: number } | null>(null)
const request = ref<{ id: string; title: string }>()
const sections = [
  { key: 'went_well', label: 'What went well' },
  { key: 'improve', label: 'What could improve' },
  { key: 'action_notes', label: 'Action items' },
] as const
const notes = useQuery({
  queryKey: computed(() => queryKeys.sprintRetrospective.of(props.sprint.id)),
  queryFn: async ({ signal }) => {
    const { data, error } = await db
      .from('sprint_retrospectives')
      .select('*')
      .eq('sprint_id', props.sprint.id)
      .abortSignal(signal)
      .maybeSingle()
    if (error) throw error
    return data
  },
})
const actions = useQuery({
  queryKey: computed(() => [...queryKeys.retrospectiveActions.of(props.sprint.id), page.value] as const),
  queryFn: ({ signal, queryKey: [, sprint, index] }) =>
    unwrap(
      db
        .from('sprint_retrospective_actions')
        .select('id, task_id, title')
        .eq('sprint_id', String(sprint))
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(index * pageSize, (index + 1) * pageSize)
        .abortSignal(signal),
    ),
})
function edit() {
  const current = notes.data.value
  draft.value = {
    went_well: current?.went_well ?? '',
    improve: current?.improve ?? '',
    action_notes: current?.action_notes ?? '',
    version: current?.version ?? 0,
  }
}
const save = useMutation({
  mutationFn: (value: NonNullable<typeof draft.value>) =>
    unwrap(
      db.rpc('save_sprint_retrospective', {
        p_sprint: props.sprint.id,
        p_went_well: value.went_well,
        p_improve: value.improve,
        p_action_notes: value.action_notes,
        p_version: value.version,
      }),
    ),
  onSuccess: async () => {
    await client.invalidateQueries({ queryKey: queryKeys.sprintRetrospective.of(props.sprint.id) })
    draft.value = null
  },
})
async function discard() {
  if (!draft.value) return true
  if (
    await confirm({
      title: t('Discard unsaved changes?'),
      description: t('Your retrospective edits have not been saved.'),
      confirmLabel: t('Discard'),
      destructive: true,
    })
  ) {
    draft.value = null
    void notes.refetch()
    return true
  }
  return false
}
async function close() {
  if (!save.isPending.value && (await discard())) emit('close')
}
const create = useMutation({
  mutationFn: (value: NonNullable<typeof request.value>) =>
    unwrap(
      db.rpc('create_retrospective_task', {
        p_sprint: props.sprint.id,
        p_action: value.id,
        p_title: value.title,
      }),
    ),
  onSuccess: async (taskId, value) => {
    request.value = undefined
    if (title.value.trim() === value.title) title.value = ''
    page.value = 0
    if (taskId) {
      sync.queue({ ids: [taskId] })
      void sync.flush()
      announce(props.sprint.project_id, [taskId])
    }
    await client.invalidateQueries({ queryKey: queryKeys.retrospectiveActions.of(props.sprint.id) })
  },
})
function createTask() {
  const value = title.value.trim()
  if (!props.canEdit || !value || create.isPending.value) return
  if (request.value?.title !== value) request.value = { id: crypto.randomUUID(), title: value }
  create.mutate(request.value)
}
</script>

<template>
  <UiDialog
    :open="true"
    :title="t('Retrospective for {name}', { name: sprint.name })"
    @update:open="
      (value) => {
        if (!value) void close()
      }
    "
  >
    <ErrorState v-if="notes.error.value && !draft" :error="notes.error.value" @retry="notes.refetch()" />
    <UiSkeleton v-else-if="notes.isPending.value" class="h-20" />
    <form
      v-else-if="draft"
      class="space-y-3"
      @submit.prevent="canEdit && !save.isPending.value && save.mutate({ ...draft })"
    >
      <UiField v-for="section in sections" :key="section.key" v-slot="{ id }" :label="t(section.label)">
        <UiTextarea :id="id" v-model="draft[section.key]" maxlength="5000" :disabled="save.isPending.value" />
      </UiField>
      <div class="flex gap-2">
        <UiButton type="submit" size="sm" variant="primary" :disabled="!canEdit" :loading="save.isPending.value">{{
          t('Save')
        }}</UiButton>
        <UiButton type="button" size="sm" variant="ghost" :disabled="save.isPending.value" @click="discard">{{
          t('Cancel')
        }}</UiButton>
      </div>
    </form>
    <div v-else class="space-y-2">
      <div v-for="section in sections" :key="section.key">
        <h3 class="text-xs font-semibold">{{ t(section.label) }}</h3>
        <p class="whitespace-pre-wrap break-words text-sm text-muted">
          {{ notes.data.value?.[section.key] || t('None.') }}
        </p>
      </div>
      <p v-if="notes.data.value" class="text-xs text-subtle">
        {{ formatDateTime(notes.data.value.updated_at, dateStyle, timeFormat) }}
      </p>
      <UiButton v-if="canEdit" size="sm" @click="edit">{{ t('Edit retrospective') }}</UiButton>
    </div>
    <div class="mt-4 space-y-2 border-t pt-3">
      <h3 class="text-xs font-semibold">{{ t('Follow-up tasks') }}</h3>
      <ErrorState v-if="actions.error.value" :error="actions.error.value" @retry="actions.refetch()" />
      <UiSkeleton v-else-if="actions.isPending.value" class="h-6" />
      <ul v-else-if="actions.data.value?.length" class="space-y-1">
        <li v-for="action in actions.data.value.slice(0, pageSize)" :key="action.id" class="break-words">
          <NuxtLink v-if="action.task_id" :to="`/t/${action.task_id}`" class="text-primary hover:underline">{{
            action.title
          }}</NuxtLink>
          <span v-else class="text-subtle">{{ action.title }}</span>
        </li>
      </ul>
      <div v-if="page || (actions.data.value?.length ?? 0) > pageSize" class="flex gap-2">
        <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
        <UiButton size="sm" :disabled="(actions.data.value?.length ?? 0) <= pageSize" @click="page++">{{
          t('Next page')
        }}</UiButton>
      </div>
      <form v-if="canEdit" @submit.prevent="createTask">
        <UiField v-slot="{ id }" :label="t('New follow-up task')">
          <div class="flex flex-wrap gap-2">
            <UiInput
              :id="id"
              v-model="title"
              class="min-w-32 flex-1"
              required
              maxlength="200"
              :disabled="create.isPending.value"
            />
            <UiButton type="submit" size="sm" :disabled="!title.trim()" :loading="create.isPending.value">
              {{ t('Create task') }}
            </UiButton>
          </div>
        </UiField>
      </form>
    </div>
  </UiDialog>
</template>
