<script setup lang="ts">
import { toast } from 'vue-sonner'
import { isAdmin } from '#shared/utils/permissions'
import { useProjectContext } from '~/features/projects/context'
import { useTemplateActions } from '~/features/tasks/templates'
import { useAppContext } from '~/features/workspaces/queries'

const { board } = useProjectContext()
const ui = useUiStore()
const workspaceId = computed(() => board.value.project.workspace_id)
const context = useAppContext()
const admin = computed(() => isAdmin(context.data.value?.workspaces.find((w) => w.id === workspaceId.value)?.role))
const actions = useTemplateActions(workspaceId)

const name = ref('')
const scope = ref<'project' | 'workspace'>('project')
const error = ref('')
watch(
  () => ui.templateSource,
  (source) => {
    name.value = source?.title.slice(0, 80) ?? ''
    scope.value = 'project'
    error.value = ''
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  ui.templateSource = null
})
const open = computed({
  get: () => !!ui.templateSource,
  set: (value) => {
    if (!value) ui.templateSource = null
  },
})

async function submit() {
  if (!name.value.trim()) return void (error.value = 'Name the template')
  try {
    await actions.saveFromTask.mutateAsync({
      taskId: ui.templateSource!.taskId,
      name: name.value.trim(),
      workspaceWide: scope.value === 'workspace',
    })
    toast.success('Template saved. Pick it when you create a task.')
    ui.templateSource = null
  } catch {
    // The toast explains; the dialog keeps what was typed.
  }
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    title="Save as template"
    description="Keeps the title, description, priority, type, estimate, labels, checklist and subtasks. Comments, history, tracked time, attachments, links, people and dates are left out."
  >
    <form id="save-template" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id, invalid }" label="Template name" :error="error"
        ><UiInput :id="id" v-model="name" autofocus maxlength="80" :aria-invalid="invalid"
      /></UiField>
      <UiField
        v-if="admin"
        v-slot="{ id }"
        label="Available in"
        :hint="scope === 'workspace' ? 'Everyone in the workspace will be able to read its contents.' : undefined"
        ><UiSelect :id="id" v-model="scope"
          ><option value="project">This project</option>
          <option value="workspace">Every project in the workspace</option></UiSelect
        ></UiField
      >
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">Cancel</UiButton>
      <UiButton type="submit" form="save-template" variant="primary" :loading="actions.saveFromTask.isPending.value"
        >Save template</UiButton
      >
    </template>
  </UiDialog>
</template>
