<script setup lang="ts">
import { CalendarDays, CircleAlert } from '@lucide/vue'
import { dueLabel, dueState, formatDate } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'

const props = defineProps<{ due: string; completedAt?: string | null }>()
const state = computed(() => dueState({ due_date: props.due, completed_at: props.completedAt ?? null }))
const { dateStyle } = usePrefs()
</script>

<template>
  <span
    class="inline-flex items-center gap-1 whitespace-nowrap"
    :class="
      state === 'overdue'
        ? 'font-medium text-destructive'
        : state === 'today'
          ? 'font-medium text-warning'
          : 'text-muted'
    "
    :title="formatDate(due, dateStyle)"
  >
    <component :is="state === 'overdue' ? CircleAlert : CalendarDays" class="size-3" aria-hidden="true" />
    {{ state === 'completed' ? formatDate(due, dateStyle) : dueLabel(due) }}
    <span v-if="state === 'overdue'" class="sr-only">{{ t('(overdue)') }}</span>
  </span>
</template>
