<script setup lang="ts">
import { ChevronDown, ExternalLink } from '@lucide/vue'
import type { CustomField, FieldValue } from '#shared/types/fields'
import { parseFieldInput, safeUrl, selectedOptions } from '#shared/utils/fields'
import { t } from '#shared/utils/i18n'
import type { MenuItem } from '~/utils/menu'

/** One control for one value of one custom field. `null` means the value should be cleared. */
const props = defineProps<{
  field: CustomField
  value?: FieldValue
  disabled?: boolean
  id?: string
  /** For a table cell: the control fills the cell. */
  compact?: boolean
}>()
const emit = defineEmits<{ change: [value: FieldValue | null]; validity: [valid: boolean] }>()

const asText = (value: FieldValue | undefined) => (value === undefined ? '' : String(value))
const draft = ref(asText(props.value))
const error = ref('')
// What arrives from elsewhere replaces the box, unless the person is in the middle of correcting it.
watch(
  () => props.value,
  (value) => {
    if (!error.value) draft.value = asText(value)
  },
)

function commit() {
  const parsed = parseFieldInput(props.field, draft.value)
  error.value = parsed.error ?? ''
  emit('validity', !parsed.error)
  if (parsed.error) return
  draft.value = asText(parsed.value)
  if (parsed.value !== props.value) emit('change', parsed.value ?? null)
}
function revert() {
  error.value = ''
  emit('validity', true)
  draft.value = asText(props.value)
}

const chosen = computed(() => selectedOptions(props.field, props.value))
const menu = computed<MenuItem[]>(() =>
  props.field.options.map((option) => {
    const on = chosen.value.some((o) => o.id === option.id)
    return {
      label: option.name,
      color: option.color,
      checked: on,
      onSelect: () => {
        const ids = chosen.value.map((o) => o.id)
        const next = on ? ids.filter((id) => id !== option.id) : [...ids, option.id]
        emit('change', next.length ? next : null)
      },
    }
  }),
)
const link = computed(() => (props.field.kind === 'url' ? safeUrl(props.value) : null))
const errorId = useId()
</script>

<template>
  <div class="flex min-w-0 flex-col gap-0.5">
    <UiCheckbox
      v-if="field.kind === 'checkbox'"
      :model-value="value === true"
      :label="field.name"
      :disabled="disabled"
      class="mx-1.5"
      @update:model-value="emit('change', $event === true ? true : null)"
    />
    <UiSelect
      v-else-if="field.kind === 'single_select'"
      :id="id"
      :model-value="typeof value === 'string' ? value : ''"
      :disabled="disabled"
      :aria-label="field.name"
      class="w-full max-w-56"
      @update:model-value="emit('change', String($event) || null)"
    >
      <option value="">{{ t('None') }}</option>
      <option v-for="o in field.options" :key="o.id" :value="o.id">{{ o.name }}</option>
    </UiSelect>
    <ActionMenu v-else-if="field.kind === 'multi_select'" :items="menu" keep-open :disabled="disabled">
      <button
        :id="id"
        type="button"
        class="flex min-h-8 w-full max-w-72 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md px-1.5 text-left hover:bg-hover disabled:hover:bg-transparent"
        :disabled="disabled"
        :aria-label="t('Edit {name}', { name: field.name })"
      >
        <span v-for="o in chosen" :key="o.id" class="flex items-center gap-1"
          ><span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(o.color) }" />{{ o.name }}</span
        >
        <span v-if="!chosen.length" class="text-subtle">{{ t('None') }}</span>
        <ChevronDown v-if="!disabled" class="ml-auto size-3.5 text-subtle" aria-hidden="true" />
      </button>
    </ActionMenu>
    <div v-else class="flex items-center gap-1">
      <UiInput
        :id="id"
        v-model="draft"
        :type="field.kind === 'date' ? 'date' : 'text'"
        :inputmode="field.kind === 'number' ? 'decimal' : field.kind === 'url' ? 'url' : undefined"
        :maxlength="field.kind === 'url' ? 500 : 1000"
        :disabled="disabled"
        :aria-label="field.name"
        :aria-invalid="!!error || undefined"
        :aria-describedby="error ? errorId : undefined"
        :class="[
          field.kind === 'number' || field.kind === 'date' ? 'max-w-48' : 'max-w-72',
          compact && 'h-7 min-w-0 border-transparent bg-transparent text-xs hover:border-border-strong',
        ]"
        @change="commit"
        @keydown.enter.prevent="commit"
        @keydown.esc="revert"
      />
      <a
        v-if="link"
        :href="link"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-foreground"
        :aria-label="t('Open {name} in a new tab', { name: field.name })"
        ><ExternalLink class="size-3.5" aria-hidden="true"
      /></a>
    </div>
    <p v-if="error" :id="errorId" class="text-xs text-destructive" role="alert">{{ error }}</p>
  </div>
</template>
