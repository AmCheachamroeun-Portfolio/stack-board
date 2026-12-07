<script setup lang="ts">
import { useWorkspace } from '~/features/workspaces/queries'
import type { z } from 'zod'
import { fieldErrors, projectSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { suggestProjectKey } from '#shared/utils/tasks'
import { templateContents } from '#shared/utils/templates'
import { useProjectActions } from '~/features/projects/queries'
import { useProjectTemplates } from '~/features/templates/queries'

const ui = useUiStore()
const { id: workspaceId, workspace } = useWorkspace()
const actions = useProjectActions()
const blank = (): z.input<typeof projectSchema> => ({
  name: '',
  key: '',
  description: '',
  icon: 'layers',
  color: 'viridian',
  visibility: workspace.value?.default_project_visibility ?? 'workspace',
  startDate: null,
  dueDate: null,
  sprints: false,
})
const form = ref(blank())
const errors = ref<Record<string, string>>({})
const template = ref('')
const templates = [
  { value: '', label: t('Blank'), hint: t('Backlog, To Do, In Progress, In Review and Done.') },
  {
    value: 'software',
    label: t('Software development'),
    hint: t('A review stage, a work-in-progress limit and sprints.'),
  },
  { value: 'bugs', label: t('Bug tracking'), hint: t('Reported, Triaged, Fixing, Verifying and Closed.') },
  { value: 'personal', label: t('Personal productivity'), hint: t('Someday, This week, Doing and Done.') },
  { value: 'team', label: t('General team'), hint: t('To Do, In Progress, Waiting and Done.') },
]
// The workspace's own templates are listed beside the built-in ones, under values that cannot collide with them.
const CUSTOM = 'custom:'
const own = useProjectTemplates(
  workspaceId,
  computed(() => ui.newProject),
)
const saved = computed(() => own.query.data.value ?? [])
const custom = computed(() => saved.value.find((item) => CUSTOM + item.id === template.value))
const hint = computed(() => {
  const item = custom.value
  if (item) return [item.description, templateContents(item)].filter(Boolean).join(' · ')
  return templates.find((entry) => entry.value === template.value)?.hint ?? ''
})
// A saved template brings its own starting values, which can still be changed before creating.
watch(
  () => custom.value?.id,
  (id, previous) => {
    if (!id && !previous) return
    if (!id && template.value.startsWith(CUSTOM)) template.value = ''
    const { description, icon, color, visibility } = custom.value?.defaults ?? blank()
    Object.assign(form.value, { description, icon, color, visibility })
  },
)

watch(
  () => ui.newProject,
  (open) => {
    if (open) {
      form.value = blank()
      errors.value = {}
      template.value = ''
    }
  },
  // The dialog is loaded on first use, so it may mount already open.
  { immediate: true },
)
watch(
  () => form.value.name,
  (name, previous) => {
    if (!form.value.key || form.value.key === suggestProjectKey(previous ?? ''))
      form.value.key = suggestProjectKey(name)
  },
)

async function submit() {
  if (actions.create.isPending.value || (template.value.startsWith(CUSTOM) && !custom.value)) return
  const parsed = projectSchema.safeParse(form.value)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success || !workspaceId.value) return
  try {
    const id = await actions.create.mutateAsync({
      ...parsed.data,
      workspaceId: workspaceId.value,
      template: custom.value || !template.value ? undefined : template.value,
      customTemplate: custom.value?.id,
    })
    ui.newProject = false
    await navigateTo(`/p/${id}/board`)
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      errors.value = { key: t('This key is already used in the workspace') }
  }
}
</script>

<template>
  <UiDialog v-model:open="ui.newProject" :title="t('New project')" wide>
    <form id="new-project" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id }" :label="t('Template')" :hint="hint">
        <UiSelect :id="id" v-model="template">
          <option v-for="entry in templates" :key="entry.value" :value="entry.value">{{ entry.label }}</option>
          <optgroup v-if="saved.length" :label="t('Saved in this workspace')">
            <option v-for="item in saved" :key="item.id" :value="CUSTOM + item.id">{{ item.name }}</option>
          </optgroup>
        </UiSelect>
      </UiField>
      <ProjectFields v-model="form" :errors="errors" :hide-sprints="!!template" />
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="ui.newProject = false">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="new-project" variant="primary" :loading="actions.create.isPending.value">{{
        t('Create project')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
