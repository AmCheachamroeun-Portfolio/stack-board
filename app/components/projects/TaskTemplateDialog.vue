<script setup lang="ts">
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import { fieldErrors, templateSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { assignableMilestones } from '#shared/utils/milestones'
import type { Json } from '#shared/types/database.types'
import type { TaskTemplate } from '#shared/types/models'
import { useProjectContext } from '~/features/projects/context'
import { useTemplateActions } from '~/features/tasks/templates'

const props = defineProps<{ template: TaskTemplate | null; admin: boolean }>()
const emit = defineEmits<{ close: [] }>()
const { projectId, board } = useProjectContext()
const actions = useTemplateActions(computed(() => board.value.project.workspace_id))

// The dialog is mounted per template, so its starting values are read once.
const source = props.template
const form = reactive({
  name: source?.name ?? '',
  title: source?.title ?? '',
  priority: (source?.priority ?? 'none') as Priority,
  type: (source?.type ?? 'task') as TaskType,
  estimate: source?.estimate_hours?.toString() ?? '',
  points: source?.story_points?.toString() ?? '',
  checklist: source?.checklist.join('\n') ?? '',
  subtasks: source?.subtasks.join('\n') ?? '',
  scope: 'project' as 'project' | 'workspace',
  milestone: source?.milestone_name ?? '',
})
// A template keeps the name only, so the name it already has stays on offer even where this project lacks it.
const milestoneNames = computed(() => {
  const names = assignableMilestones(board.value.milestones).map((m) => m.name)
  const kept = source?.milestone_name
  return [...new Set(kept && !names.some((n) => n.toLowerCase() === kept.toLowerCase()) ? [kept, ...names] : names)]
})
const description = shallowRef<{ json: Json | null; text: string }>({
  json: source?.description ?? null,
  text: source?.description_text ?? '',
})

// Labels are matched by name when the template is used, so ones from other projects are offered too.
const labels = computed(() => {
  const known = new Map(board.value.labels.map((l) => [l.name.toLowerCase(), { name: l.name, color: l.color }]))
  source?.label_names.forEach((name, i) => {
    if (!known.has(name.toLowerCase())) known.set(name.toLowerCase(), { name, color: source.label_colors[i]! })
  })
  return [...known.values()]
})
const chosen = ref(new Set(source?.label_names.map((n) => n.toLowerCase()) ?? []))
function toggle(name: string, on: boolean) {
  const next = new Set(chosen.value)
  if (on) next.add(name.toLowerCase())
  else next.delete(name.toLowerCase())
  chosen.value = next
}

const errors = ref<Record<string, string>>({})
const saving = computed(() => actions.create.isPending.value || actions.update.isPending.value)
async function submit() {
  const parsed = templateSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  const picked = labels.value.filter((l) => chosen.value.has(l.name.toLowerCase()))
  if (picked.length > 20) errors.value.labels = t('Choose up to 20 labels')
  if (!parsed.success || picked.length > 20) return
  const v = parsed.data
  const fields = {
    name: v.name,
    title: v.title,
    priority: form.priority,
    type: form.type,
    estimate_hours: v.estimate,
    story_points: v.points,
    checklist: v.checklist,
    subtasks: v.subtasks,
    label_names: picked.map((l) => l.name),
    label_colors: picked.map((l) => l.color),
    description: description.value.json,
    description_text: description.value.text,
    // Left out where it was never set, so a database without the column still accepts the template.
    ...((form.milestone || source?.milestone_name) && { milestone_name: form.milestone || null }),
  }
  try {
    if (source) await actions.update.mutateAsync({ id: source.id, ...fields })
    else await actions.create.mutateAsync({ ...fields, project_id: form.scope === 'project' ? projectId.value : null })
    emit('close')
  } catch {
    // The toast explains; the dialog keeps what was typed.
  }
}
</script>

<template>
  <UiDialog
    :open="true"
    wide
    :title="source ? t('Edit template') : t('New task template')"
    @update:open="emit('close')"
  >
    <form id="task-template" class="flex flex-col gap-3" @submit.prevent="submit">
      <div class="grid gap-3 sm:grid-cols-2">
        <UiField v-slot="{ id, invalid }" :label="t('Template name')" :error="errors.name"
          ><UiInput :id="id" v-model="form.name" autofocus maxlength="80" :aria-invalid="invalid"
        /></UiField>
        <UiField v-if="!source && admin" v-slot="{ id }" :label="t('Available in')"
          ><UiSelect :id="id" v-model="form.scope"
            ><option value="project">{{ t('This project') }}</option>
            <option value="workspace">{{ t('Every project in the workspace') }}</option></UiSelect
          ></UiField
        >
      </div>
      <UiField v-slot="{ id, invalid }" :label="t('Task title')" :error="errors.title"
        ><UiInput :id="id" v-model="form.title" maxlength="200" :aria-invalid="invalid"
      /></UiField>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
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
        <UiField v-slot="{ id, invalid }" :label="t('Estimate (h)')" :error="errors.estimate"
          ><UiInput :id="id" v-model="form.estimate" inputmode="decimal" :aria-invalid="invalid"
        /></UiField>
        <UiField v-slot="{ id, invalid }" :label="t('Story points')" :error="errors.points"
          ><UiInput :id="id" v-model="form.points" inputmode="numeric" :aria-invalid="invalid"
        /></UiField>
      </div>
      <UiField
        v-if="milestoneNames.length"
        v-slot="{ id }"
        :label="t('Milestone')"
        :hint="t('Used when the project has an open milestone with this name. Nothing is created otherwise.')"
        ><UiSelect :id="id" v-model="form.milestone"
          ><option value="">{{ t('None') }}</option>
          <option v-for="name in milestoneNames" :key="name" :value="name">{{ name }}</option></UiSelect
        ></UiField
      >
      <fieldset v-if="labels.length">
        <legend class="mb-1 text-xs font-medium text-muted">{{ t('Labels') }}</legend>
        <div class="flex flex-wrap gap-x-4 gap-y-1.5">
          <label v-for="l in labels" :key="l.name" class="flex cursor-pointer items-center gap-1.5 text-xs">
            <UiCheckbox
              :model-value="chosen.has(l.name.toLowerCase())"
              :label="l.name"
              @update:model-value="toggle(l.name, $event === true)"
            />
            <span class="size-2 rounded-full" :style="{ background: colorVar(l.color) }" aria-hidden="true" />{{
              l.name
            }}
          </label>
        </div>
        <p v-if="errors.labels" class="mt-1 text-xs text-destructive" role="alert">{{ errors.labels }}</p>
      </fieldset>
      <div class="grid gap-3 sm:grid-cols-2">
        <UiField
          v-slot="{ id, invalid }"
          :label="t('Checklist')"
          :hint="t('One item per line')"
          :error="errors.checklist"
          ><UiTextarea :id="id" v-model="form.checklist" :aria-invalid="invalid"
        /></UiField>
        <UiField
          v-slot="{ id, invalid }"
          :label="t('Subtasks')"
          :hint="t('One title per line')"
          :error="errors.subtasks"
          ><UiTextarea :id="id" v-model="form.subtasks" :aria-invalid="invalid"
        /></UiField>
      </div>
      <div>
        <p class="mb-1 text-xs font-medium text-muted">{{ t('Description') }}</p>
        <LazyRichEditor
          :content="source?.description ?? null"
          :members="board.members"
          :label="t('Template description')"
          :placeholder="t('What every task made from this should say…')"
          @change="description = { json: $event.empty ? null : $event.json, text: $event.text }"
          @submit="submit"
        />
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="task-template" variant="primary" :loading="saving">{{
        source ? t('Save template') : t('Create template')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
