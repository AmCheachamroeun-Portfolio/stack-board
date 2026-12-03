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

watch(
  () => ui.newProject,
  (open) => {
    if (open) {
      form.value = blank()
      errors.value = {}
    }
  },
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
    const id = await actions.create.mutateAsync({ ...parsed.data, workspaceId: workspaceId.value })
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
      <ProjectFields v-model="form" :errors="errors" />
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="ui.newProject = false">Cancel</UiButton>
      <UiButton type="submit" form="new-project" variant="primary" :loading="actions.create.isPending.value"
        >Create project</UiButton
      >
    </template>
  </UiDialog>
</template>
