<script setup lang="ts">
import { PROJECT_HEALTH } from '#shared/constants'
import { fieldErrors, healthSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { useSetHealth } from '~/features/projects/overview'

const emit = defineEmits<{ close: [] }>()
const { projectId, board } = useProjectContext()
const save = useSetHealth(projectId)

// The dialog is mounted when opened, so its starting values are read once.
const form = reactive({
  health: board.value.project.health ?? '',
  note: board.value.project.health_note ?? '',
})
const errors = ref<Record<string, string>>({})

async function submit() {
  const parsed = healthSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  try {
    await save.mutateAsync({ health: parsed.data.health, note: parsed.data.health ? parsed.data.note : '' })
    emit('close')
  } catch {
    // The toast explains; the dialog keeps what was typed.
  }
}
</script>

<template>
  <UiDialog
    :open="true"
    :title="t('Project status')"
    :description="t('Your own judgement of how the project is going. It is not worked out from the tasks.')"
    @update:open="emit('close')"
  >
    <form id="health-form" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id }" :label="t('Status')" :error="errors.health"
        ><UiSelect :id="id" v-model="form.health"
          ><option value="">{{ t('Not set') }}</option>
          <option v-for="h in PROJECT_HEALTH" :key="h.value" :value="h.value">{{ t(h.label) }}</option></UiSelect
        ></UiField
      >
      <UiField
        v-slot="{ id, invalid }"
        :label="t('Explanation')"
        :hint="form.health ? t('Optional. Everyone who can see the project can read it.') : t('Choose a status first.')"
        :error="errors.note"
        ><UiTextarea :id="id" v-model="form.note" maxlength="1000" :disabled="!form.health" :aria-invalid="invalid"
      /></UiField>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="health-form" variant="primary" :loading="save.isPending.value"
        >{{ t('Save status') }}</UiButton
      >
    </template>
  </UiDialog>
</template>
