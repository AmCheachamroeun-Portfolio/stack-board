<script setup lang="ts">
import { fieldErrors, workspaceSchema } from '#shared/schemas'
import type { ColorName } from '#shared/constants'
import { t } from '#shared/utils/i18n'
import { useSwitchWorkspace, useWorkspaceActions } from '~/features/workspaces/queries'

const ui = useUiStore()
const actions = useWorkspaceActions()
const switchTo = useSwitchWorkspace()
const form = reactive({ name: '', icon: 'layers' as string, color: 'viridian' as ColorName | string })
const errors = ref<Record<string, string>>({})
watch(
  () => ui.newWorkspace,
  (open) => {
    if (open) {
      form.name = ''
      errors.value = {}
    }
  },
  { immediate: true },
)

async function submit() {
  const parsed = workspaceSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  const id = await actions.create.mutateAsync(parsed.data)
  await switchTo(id)
  ui.newWorkspace = false
  await navigateTo('/')
}
</script>

<template>
  <UiDialog
    v-model:open="ui.newWorkspace"
    :title="t('New workspace')"
    :description="t('A shared space for a team, with its own members and projects.')"
  >
    <form id="new-workspace" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="errors.name"
        ><UiInput :id="id" v-model="form.name" :aria-invalid="invalid" maxlength="60"
      /></UiField>
      <div>
        <p class="mb-1 text-xs font-medium text-muted">{{ t('Colour') }}</p>
        <ColorPicker v-model="form.color" />
      </div>
      <div>
        <p class="mb-1 text-xs font-medium text-muted">{{ t('Icon') }}</p>
        <IconPicker v-model="form.icon" :color="form.color" />
      </div>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="ui.newWorkspace = false">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="new-workspace" variant="primary" :loading="actions.create.isPending.value"
        >{{ t('Create workspace') }}</UiButton
      >
    </template>
  </UiDialog>
</template>
