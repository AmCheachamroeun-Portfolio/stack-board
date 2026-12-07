<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import type { TaskDetail } from '#shared/types/models'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'
import { useRelatedTaskSearch } from '~/features/tasks/relatedSearch'

const props = defineProps<{ task: TaskDetail; busy: boolean }>()
const { tasks } = useProjectContext()
const db = useDb()
const client = useQueryClient()
const { confirm } = useConfirm()
const source = ref('')
const name = ref('')
const search = ref('')
const template = ref('')
const page = ref(0)
const pageSize = 20
const candidates = useRelatedTaskSearch(
  computed(() => props.task.id),
  search,
  ref(true),
  ref(false),
  true,
)
watch(search, () => {
  source.value = ''
})
watch(page, () => {
  template.value = ''
})

const templates = useQuery({
  queryKey: computed(() => [...queryKeys.checklistTemplates.of(props.task.project_id), page.value] as const),
  queryFn: ({ queryKey: [, project, index], signal }) =>
    unwrap(
      db
        .from('checklist_templates')
        .select('id, name')
        .eq('project_id', String(project))
        .order('name')
        .order('id')
        .range(index * pageSize, (index + 1) * pageSize)
        .abortSignal(signal),
    ),
})
const save = useMutation({
  mutationFn: (value: { taskId: string; projectId: string; name: string }) =>
    unwrap(db.rpc('save_checklist_template', { p_task: value.taskId, p_name: value.name })),
  onSuccess: (_id, value) => {
    if (value.taskId === props.task.id && name.value.trim() === value.name) name.value = ''
    return client.invalidateQueries({ queryKey: queryKeys.checklistTemplates.of(value.projectId) })
  },
})
const remove = useMutation({
  mutationFn: (value: { id: string; projectId: string }) =>
    affected(db.from('checklist_templates').delete().eq('id', value.id).eq('project_id', value.projectId).select('id')),
  onSuccess: (_rows, value) => {
    if (template.value === value.id) template.value = ''
    return client.invalidateQueries({ queryKey: queryKeys.checklistTemplates.of(value.projectId) })
  },
})
const disabled = computed(() => props.busy || save.isPending.value || remove.isPending.value)
const selectedTemplate = computed(() =>
  templates.data.value?.slice(0, pageSize).find((item) => item.id === template.value),
)
function copyFromTask() {
  if (!disabled.value && candidates.ready.value && candidates.data.value?.some((item) => item.id === source.value))
    tasks.copyChecklist.mutate(
      { taskId: props.task.id, sourceId: source.value },
      {
        onSuccess: () => {
          source.value = ''
          search.value = ''
        },
      },
    )
}
function useTemplate() {
  if (!disabled.value && selectedTemplate.value)
    tasks.copyChecklist.mutate(
      { taskId: props.task.id, templateId: selectedTemplate.value.id },
      {
        onSuccess: () => {
          template.value = ''
        },
      },
    )
}
function saveTemplate() {
  if (!disabled.value && name.value.trim())
    save.mutate({ taskId: props.task.id, projectId: props.task.project_id, name: name.value.trim() })
}
async function deleteTemplate() {
  const selected = selectedTemplate.value
  const projectId = props.task.project_id
  if (
    !selected ||
    disabled.value ||
    !(await confirm({
      title: t('Delete checklist template?'),
      description: t('Existing task checklists keep their items.'),
      confirmLabel: t('Delete'),
      destructive: true,
    }))
  )
    return
  if (projectId === props.task.project_id) remove.mutate({ id: selected.id, projectId })
}
</script>

<template>
  <div class="my-2 space-y-3 rounded-lg border border-border p-3">
    <form class="space-y-1.5" @submit.prevent="copyFromTask">
      <UiField v-slot="{ id }" :label="t('Copy checklist from a task')">
        <UiInput
          :id="id"
          v-model="search"
          type="search"
          maxlength="120"
          :placeholder="t('Find a task by title or key')"
        />
      </UiField>
      <ErrorState
        v-if="candidates.ready.value && candidates.error.value"
        :error="candidates.error.value"
        @retry="candidates.refetch()"
      />
      <div v-else-if="candidates.ready.value && candidates.data.value?.length" class="flex flex-wrap gap-2">
        <UiSelect v-model="source" class="flex-1 min-w-32" :aria-label="t('Choose a task')">
          <option value="">{{ t('Choose a task') }}</option>
          <option v-for="item in candidates.data.value" :key="item.id" :value="item.id">
            {{ taskKey(item.project_key, item.number) }} {{ item.title }}
          </option>
        </UiSelect>
        <UiButton type="submit" size="sm" :disabled="disabled || !source">{{ t('Copy checklist') }}</UiButton>
      </div>
      <p v-else-if="candidates.ready.value && candidates.isSuccess.value" class="text-xs text-subtle">
        {{ t('No matching tasks') }}
      </p>
    </form>
    <form v-if="task.checklist.length" class="space-y-1.5" @submit.prevent="saveTemplate">
      <UiField v-slot="{ id }" :label="t('Save checklist as a template')">
        <div class="flex flex-wrap gap-2">
          <UiInput
            :id="id"
            v-model="name"
            maxlength="80"
            required
            class="min-w-32 flex-1"
            :placeholder="t('Template name')"
          />
          <UiButton type="submit" size="sm" :disabled="disabled || !name.trim()" :loading="save.isPending.value">
            {{ t('Save template') }}
          </UiButton>
        </div>
      </UiField>
    </form>
    <ErrorState v-if="templates.error.value" :error="templates.error.value" @retry="templates.refetch()" />
    <UiSkeleton v-else-if="templates.isPending.value" class="h-8" />
    <div v-else-if="page || templates.data.value?.length" class="space-y-1.5">
      <form class="flex flex-wrap gap-2" @submit.prevent="useTemplate">
        <UiSelect v-model="template" class="min-w-32 flex-1" :aria-label="t('Checklist template')">
          <option value="">{{ t('Checklist template') }}</option>
          <option v-for="item in templates.data.value?.slice(0, pageSize)" :key="item.id" :value="item.id">
            {{ item.name }}
          </option>
        </UiSelect>
        <UiButton type="submit" size="sm" :disabled="disabled || !selectedTemplate">{{ t('Apply template') }}</UiButton>
        <UiButton
          type="button"
          size="sm"
          variant="ghost"
          :disabled="disabled || !selectedTemplate"
          @click="deleteTemplate"
          >{{ t('Delete template') }}</UiButton
        >
      </form>
      <div v-if="page || (templates.data.value?.length ?? 0) > pageSize" class="flex gap-2">
        <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous') }}</UiButton>
        <UiButton size="sm" :disabled="(templates.data.value?.length ?? 0) <= pageSize" @click="page++">{{
          t('Next')
        }}</UiButton>
      </div>
    </div>
  </div>
</template>
