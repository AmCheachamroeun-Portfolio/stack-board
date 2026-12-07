<script setup lang="ts">
import { toast } from 'vue-sonner'
import type { MoveOptions } from '#shared/types/bulk'
import { t, tp } from '#shared/utils/i18n'
import { describeMove } from '#shared/utils/move'
import { useProjectContext } from '~/features/projects/context'
import { useProjects } from '~/features/projects/queries'
import { useDestinationColumns, useMovePreview, useMoveTasks, type MoveRequest } from '~/features/tasks/move'

const { projectId, board } = useProjectContext()
const ui = useUiStore()
const panel = useTaskPanel()
const projects = useProjects()
const move = useMoveTasks(projectId)

const destinations = computed(
  () =>
    projects.data.value?.filter(
      (p) => p.id !== projectId.value && !p.archived_at && p.workspace_id === board.value.project.workspace_id,
    ) ?? [],
)
const target = ref('')
const column = ref('')
const createLabels = ref(true)
const createFields = ref(false)
watch(target, () => {
  column.value = ''
  createFields.value = false
})
const columns = useDestinationColumns(target)

const ids = computed(() => ui.moveSource?.ids ?? [])
const request = computed<MoveRequest | null>(() => {
  if (!target.value || !ids.value.length) return null
  const options: MoveOptions = {
    source_project: projectId.value,
    create_labels: createLabels.value,
    create_fields: createFields.value,
  }
  return { ids: ids.value, projectId: target.value, columnId: column.value || undefined, options }
})
const preview = useMovePreview(request)
const report = computed(() => (preview.data.value ? describeMove(preview.data.value) : null))
/** Whether the destination lets this person add fields is only known to the database, which says so. */
const wantsFields = computed(() => !!preview.data.value?.fields.length || createFields.value)

const close = () => (ui.moveSource = null)
onBeforeUnmount(close)

async function submit() {
  const value = request.value
  if (!value || !report.value || preview.isFetching.value || preview.error.value || move.isPending.value) return
  const name = destinations.value.find((p) => p.id === value.projectId)?.name ?? ''
  const open = panel.taskId.value
  try {
    const result = await move.mutateAsync(value)
    if (open && value.ids.includes(open)) await panel.close()
    toast.success(
      tp(result.moved, 'Moved {count} task to {project}', 'Moved {count} tasks to {project}', { project: name }),
      {
        action: {
          label: t('Open'),
          onClick: () => void navigateTo({ path: `/p/${value.projectId}/board`, query: { task: value.ids[0] } }),
        },
      },
    )
    close()
  } catch {
    // The toast explains; the dialog stays so the choices can be changed.
  }
}
</script>

<template>
  <UiDialog
    :open="true"
    :title="ui.moveSource?.label ?? t('Move to project')"
    :description="
      t(
        'Descriptions, comments, attachments, checklists, history and tracked time stay with each task. Tasks get a new key.',
      )
    "
    @update:open="close"
  >
    <form id="move-tasks" class="flex flex-col gap-3" @submit.prevent="submit">
      <p v-if="projects.data.value && !destinations.length" class="text-xs text-muted">
        {{ t('There is no other project in this workspace to move to.') }}
      </p>
      <UiField v-slot="{ id }" :label="t('Destination project')">
        <UiSelect :id="id" v-model="target" class="w-full">
          <option value="" disabled>{{ t('Choose a project…') }}</option>
          <option v-for="p in destinations" :key="p.id" :value="p.id">{{ p.name }} ({{ p.key }})</option>
        </UiSelect>
      </UiField>
      <UiField v-slot="{ id }" :label="t('Column')">
        <UiSelect :id="id" v-model="column" class="w-full" :disabled="!target || !columns.data.value">
          <option value="">{{ t('Match each task by its status') }}</option>
          <option v-for="c in columns.data.value ?? []" :key="c.id" :value="c.id">{{ c.name }}</option>
        </UiSelect>
      </UiField>
      <label class="flex items-center justify-between gap-3 text-[0.8125rem]">
        <span>{{ t('Create labels that are missing there') }}</span>
        <UiSwitch v-model="createLabels" :label="t('Create labels that are missing there')" />
      </label>
      <label v-if="wantsFields" class="flex items-center justify-between gap-3 text-[0.8125rem]">
        <span
          >{{ t('Create custom fields that are missing there') }}
          <span class="block text-xs text-subtle">{{ t('Needs permission to manage that project.') }}</span></span
        >
        <UiSwitch v-model="createFields" :label="t('Create custom fields that are missing there')" />
      </label>

      <div v-if="request" class="rounded-lg bg-sunken p-3 text-xs" aria-live="polite">
        <p v-if="preview.isFetching.value" class="text-muted">{{ t('Checking what will change…') }}</p>
        <p v-else-if="preview.error.value" class="text-destructive" role="alert">
          {{ toMessage(preview.error.value) }}
        </p>
        <template v-else-if="report">
          <p class="font-medium">
            {{ tp(preview.data.value!.moved, '{count} task will move.', '{count} tasks will move.') }}
          </p>
          <ul v-if="report.gains.length" class="mt-1 text-muted">
            <li v-for="line in report.gains" :key="line">{{ line }}</li>
          </ul>
          <ul v-if="report.losses.length" class="mt-1.5 list-disc pl-4 text-warning">
            <li v-for="line in report.losses" :key="line">{{ line }}</li>
          </ul>
          <p v-else class="mt-1 text-muted">{{ t('Nothing is left behind.') }}</p>
        </template>
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="close">{{ t('Cancel') }}</UiButton>
      <UiButton
        type="submit"
        form="move-tasks"
        variant="primary"
        :disabled="!request || !report || preview.isFetching.value || !!preview.error.value"
        :loading="move.isPending.value"
        >{{ t('Move') }}</UiButton
      >
    </template>
  </UiDialog>
</template>
