<script setup lang="ts">
import { useWorkspace } from '~/features/workspaces/queries'
import type { z } from 'zod'
import { fieldErrors, projectSchema } from '#shared/schemas'
import { suggestProjectKey } from '#shared/utils/tasks'
import { useProjectActions } from '~/features/projects/queries'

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
  { value: '', label: 'Blank', hint: 'Backlog, To Do, In Progress, In Review and Done.' },
  { value: 'software', label: 'Software development', hint: 'A review stage, a work-in-progress limit and sprints.' },
  { value: 'bugs', label: 'Bug tracking', hint: 'Reported, Triaged, Fixing, Verifying and Closed.' },
  { value: 'personal', label: 'Personal productivity', hint: 'Someday, This week, Doing and Done.' },
  { value: 'team', label: 'General team', hint: 'To Do, In Progress, Waiting and Done.' },
]
const chosen = computed(() => templates.find((t) => t.value === template.value)!)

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
  const parsed = projectSchema.safeParse(form.value)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success || !workspaceId.value) return
  try {
    const id = await actions.create.mutateAsync({
      ...parsed.data,
      workspaceId: workspaceId.value,
      template: template.value || undefined,
    })
    ui.newProject = false
    await navigateTo(`/p/${id}/board`)
  } catch (error) {
    if ((error as { code?: string }).code === '23505')
      errors.value = { key: 'This key is already used in the workspace' }
  }
}
</script>

<template>
  <UiDialog v-model:open="ui.newProject" title="New project" wide>
    <form id="new-project" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id }" label="Template" :hint="chosen.hint">
        <UiSelect :id="id" v-model="template"
          ><option v-for="t in templates" :key="t.value" :value="t.value">{{ t.label }}</option></UiSelect
        >
      </UiField>
      <ProjectFields v-model="form" :errors="errors" :hide-sprints="!!template" />
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="ui.newProject = false">Cancel</UiButton>
      <UiButton type="submit" form="new-project" variant="primary" :loading="actions.create.isPending.value"
        >Create project</UiButton
      >
    </template>
  </UiDialog>
</template>
