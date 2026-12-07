<script setup lang="ts">
import { Check } from '@lucide/vue'
import { formatFieldValue, selectedOptions } from '#shared/utils/fields'
import { useProjectContext } from '~/features/projects/context'

/** The values a project chose to show on cards and rows. */
const props = defineProps<{ taskId: string; inline?: boolean }>()
const { fields } = useProjectContext()
const { dateStyle } = usePrefs()
const shown = computed(() => {
  const values = fields.value.values[props.taskId]
  if (!values) return []
  return fields.value.fields
    .filter((f) => f.show_on_card && values[f.id] !== undefined)
    .map((field) => ({
      field,
      text: formatFieldValue(field, values[field.id], dateStyle.value),
      color: field.kind === 'single_select' ? selectedOptions(field, values[field.id])[0]?.color : undefined,
    }))
})
</script>

<template>
  <ul
    v-if="shown.length"
    class="flex gap-x-2 gap-y-0.5 text-[0.6875rem] text-muted"
    :class="inline ? 'overflow-hidden' : 'flex-wrap'"
  >
    <li v-for="entry in shown" :key="entry.field.id" class="flex max-w-full items-center gap-1">
      <span v-if="entry.color" class="size-1.5 shrink-0 rounded-full" :style="{ background: colorVar(entry.color) }" />
      <template v-if="entry.field.kind === 'checkbox'"
        ><Check class="size-3 shrink-0" aria-hidden="true" /><span class="truncate">{{
          entry.field.name
        }}</span></template
      >
      <template v-else
        ><span class="shrink-0 text-subtle">{{ entry.field.name }}</span
        ><span class="truncate">{{ entry.text }}</span></template
      >
    </li>
  </ul>
</template>
