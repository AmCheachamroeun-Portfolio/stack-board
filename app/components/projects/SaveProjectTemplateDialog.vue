<script setup lang="ts">
import { toast } from 'vue-sonner'
import { t } from '#shared/utils/i18n'
import { useTemplateActions } from '~/features/templates/queries'

/** Saves the shape of a project for the whole workspace to start from. Mounted anew each time it opens. */
const props = defineProps<{ projectId: string; projectName: string }>()
const emit = defineEmits<{ close: [] }>()
const actions = useTemplateActions()
const form = reactive({
  name: props.projectName.slice(0, 80),
  description: '',
  includeTasks: false,
  includeDescriptions: false,
})
const error = ref('')

async function submit() {
  if (actions.save.isPending.value) return
  const name = form.name.trim()
  error.value = name ? '' : t('Name the template.')
  if (!name) return
  try {
    await actions.save.mutateAsync({ projectId: props.projectId, ...form, name })
    toast.success(t('Template saved'))
    emit('close')
  } catch {
    // The toast explains; what was typed stays.
  }
}
</script>

<template>
  <UiDialog
    :open="true"
    :title="t('Save as project template')"
    :description="t('Everyone in the workspace can see the template and start projects from it.')"
    @update:open="emit('close')"
  >
    <form id="save-template" class="flex flex-col gap-3" @submit.prevent="submit">
      <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="error">
        <UiInput :id="id" v-model="form.name" maxlength="80" :aria-invalid="invalid" />
      </UiField>
      <UiField v-slot="{ id }" :label="t('Description')">
        <UiTextarea :id="id" v-model="form.description" maxlength="500" rows="2" />
      </UiField>
      <label class="flex items-start gap-2">
        <UiSwitch v-model="form.includeTasks" class="mt-0.5" :label="t('Include open tasks')" />
        <span>
          {{ t('Include open tasks') }}
          <span class="block text-xs text-muted">{{
            t('Up to 200. Titles, checklists, labels, priorities, estimates and custom field values are kept.')
          }}</span>
        </span>
      </label>
      <label class="flex items-start gap-2">
        <UiSwitch v-model="form.includeDescriptions" class="mt-0.5" :label="t('Include source descriptions')" />
        <span>
          {{ t('Include source descriptions') }}
          <span class="block text-xs text-muted">{{
            t(
              'Copies descriptions from the project, milestones, task templates and any included tasks. Check that they contain nothing private.',
            )
          }}</span>
        </span>
      </label>
      <p class="rounded-lg bg-active px-3 py-2 text-xs text-muted">
        {{
          t(
            'Columns, labels, custom fields, milestones and task templates are copied. People, dates, comments, attachments, tracked time and history are never included.',
          )
        }}
      </p>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton type="submit" form="save-template" variant="primary" :loading="actions.save.isPending.value">{{
        t('Save template')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
