<script setup lang="ts">
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import { taskTitleSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { assignableMilestones, defaultMilestone, milestoneOption } from '#shared/utils/milestones'
import { describeTemplate } from '#shared/utils/templates'
import { useProjectContext } from '~/features/projects/context'
import { useTaskTemplates } from '~/features/tasks/templates'

const { projectId, board, tasks } = useProjectContext()
const ui = useUiStore()
const form = reactive({
  templateId: '',
  title: '',
  columnId: '',
  priority: 'none' as Priority,
  type: 'task' as TaskType,
  dueDate: '',
  assignee: '',
  // '' leaves it to the template, if one names a milestone; 'none' is a deliberate choice of nothing.
  milestone: '',
})
const milestones = computed(() => assignableMilestones(board.value.milestones))
const error = ref('')
const open = computed({
  get: () => !!ui.composer && board.value.can_edit,
  set: (value) => {
    if (!value) ui.composer = null
  },
})
const templates = useTaskTemplates(
  projectId,
  computed(() => board.value.project.workspace_id),
  open,
)
const template = computed(() => templates.active.value.find((t) => t.id === form.templateId))
watch(template, (next, previous) => {
  if (!next) return
  // A title the person wrote themselves is kept.
  if (!form.title.trim() || form.title === previous?.title) form.title = next.title
  form.priority = next.priority
  form.type = next.type
  if (form.milestone === 'none') form.milestone = ''
  error.value = ''
})
watch(
  () => ui.composer,
  (value) => {
    if (!value) return
    Object.assign(form, {
      templateId: '',
      title: '',
      columnId:
        value.columnId ?? board.value.columns.find((c) => c.category !== 'completed')?.id ?? board.value.columns[0]?.id,
      priority: 'none',
      type: 'task',
      dueDate: value.dueDate ?? '',
      assignee: '',
      milestone: defaultMilestone(board.value.milestones, ui.view(projectId.value).filters.milestone),
    })
    error.value = ''
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  ui.composer = null
})

async function submit() {
  const title = taskTitleSchema.safeParse(form.title)
  if (!title.success) return void (error.value = title.error.issues[0]!.message)
  await tasks.create.mutateAsync({
    title: title.data,
    columnId: form.columnId,
    priority: form.priority,
    type: form.type,
    dueDate: form.dueDate || undefined,
    assignees: form.assignee ? [form.assignee] : undefined,
    templateId: template.value?.id,
    milestoneId: form.milestone === 'none' ? null : form.milestone || undefined,
  })
  ui.composer = null
}
</script>

<template>
  <UiDialog v-model:open="open" :title="t('New task')">
    <form id="composer" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField
        v-if="templates.active.value.length"
        v-slot="{ id }"
        :label="t('Template')"
        :hint="
          template
            ? describeTemplate(template) && t('Also adds: {list}', { list: describeTemplate(template) })
            : undefined
        "
        ><UiSelect :id="id" v-model="form.templateId"
          ><option value="">{{ t('No template') }}</option>
          <option v-for="item in templates.active.value" :key="item.id" :value="item.id">
            {{ item.name }}
          </option></UiSelect
        ></UiField
      >
      <UiField v-slot="{ id, invalid }" :label="t('Title')" :error="error"
        ><UiInput :id="id" v-model="form.title" autofocus maxlength="200" :aria-invalid="invalid"
      /></UiField>
      <div class="grid grid-cols-2 gap-3">
        <UiField v-slot="{ id }" :label="t('Status')"
          ><UiSelect :id="id" v-model="form.columnId"
            ><option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.name }}</option></UiSelect
          ></UiField
        >
        <UiField v-slot="{ id }" :label="t('Priority')"
          ><UiSelect :id="id" v-model="form.priority"
            ><option v-for="p in PRIORITIES" :key="p.value" :value="p.value">{{ t(p.label) }}</option></UiSelect
          ></UiField
        >
        <UiField v-slot="{ id }" :label="t('Type')"
          ><UiSelect :id="id" v-model="form.type"
            ><option v-for="item in TASK_TYPES" :key="item.value" :value="item.value">
              {{ t(item.label) }}
            </option></UiSelect
          ></UiField
        >
        <UiField v-slot="{ id }" :label="t('Due date')"
          ><UiInput :id="id" v-model="form.dueDate" type="date"
        /></UiField>
        <UiField
          v-if="milestones.length"
          v-slot="{ id }"
          :label="t('Milestone')"
          class="col-span-2"
          :hint="
            template?.milestone_name && !form.milestone
              ? t('The template’s milestone is used if this project has an open one of that name.')
              : undefined
          "
          ><UiSelect :id="id" v-model="form.milestone"
            ><option value="">
              {{
                template?.milestone_name
                  ? t('From template: {name}', { name: template.milestone_name })
                  : t('No milestone')
              }}
            </option>
            <option v-if="template?.milestone_name" value="none">{{ t('No milestone') }}</option>
            <option v-for="m in milestones" :key="m.id" :value="m.id">{{ milestoneOption(m) }}</option></UiSelect
          ></UiField
        >
        <UiField v-slot="{ id }" :label="t('Assignee')" class="col-span-2"
          ><UiSelect :id="id" v-model="form.assignee"
            ><option value="">{{ t('Unassigned') }}</option>
            <option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option></UiSelect
          ></UiField
        >
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="composer" variant="primary" :loading="tasks.create.isPending.value">{{
        t('Create task')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
