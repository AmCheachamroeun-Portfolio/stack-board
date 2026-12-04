<script setup lang="ts">
import type { BulkChanges } from '#shared/types/bulk'
import type { FieldValue } from '#shared/types/fields'
import { t, tp } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'

/** Sets or clears one date or custom field on every selected task. */
const props = defineProps<{ count: number; saving: boolean }>()
const emit = defineEmits<{ apply: [changes: BulkChanges]; close: [] }>()
const { fields } = useProjectContext()

const property = ref('due')
const value = ref<FieldValue | null>(null)
watch(property, () => (value.value = null))
const field = computed(() => fields.value.fields.find((f) => f.id === property.value))

function send(next: FieldValue | null) {
  if (property.value === 'due') emit('apply', { due_date: typeof next === 'string' ? next : null })
  else if (field.value) emit('apply', { fields: { [field.value.id]: next } })
}
</script>

<template>
  <UiDialog
    :open="true"
    :title="tp(props.count, 'Edit {count} task', 'Edit {count} tasks')"
    @update:open="emit('close')"
  >
    <form id="bulk-value" class="flex flex-col gap-3" @submit.prevent="value !== null && send(value)">
      <UiField v-slot="{ id }" :label="t('Change')">
        <UiSelect :id="id" v-model="property" class="w-full">
          <option value="due">{{ t('Due date') }}</option>
          <option v-for="f in fields.fields" :key="f.id" :value="f.id">{{ f.name }}</option>
        </UiSelect>
      </UiField>
      <UiField v-slot="{ id }" :label="t('New value')">
        <UiInput
          v-if="property === 'due'"
          :id="id"
          :model-value="typeof value === 'string' ? value : ''"
          type="date"
          @update:model-value="value = String($event) || null"
        />
        <FieldValueEditor
          v-else-if="field"
          :id="id"
          :key="field.id"
          :field="field"
          :value="value ?? undefined"
          @change="value = $event"
        />
      </UiField>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="emit('close')">{{ t('Cancel') }}</UiButton>
      <UiButton variant="secondary" :disabled="saving" @click="send(null)">{{ t('Clear value') }}</UiButton>
      <UiButton type="submit" form="bulk-value" variant="primary" :disabled="value === null" :loading="saving">{{
        t('Apply')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
