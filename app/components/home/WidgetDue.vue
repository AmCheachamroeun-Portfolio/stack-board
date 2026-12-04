<script setup lang="ts">
import type { TaskSummary } from '#shared/types/models'
import { dueState } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'

const SHOWN = 10
const props = defineProps<{ tasks: TaskSummary[]; kind: 'deadlines' | 'overdue' }>()
const list = computed(() =>
  props.tasks
    .filter((x) =>
      props.kind === 'overdue' ? dueState(x) === 'overdue' : ['today', 'upcoming'].includes(dueState(x)),
    )
    .sort((a, b) => (a.due_date ?? '').localeCompare(b.due_date ?? '')),
)
</script>

<template>
  <WidgetCard :title="kind === 'overdue' ? t('Overdue tasks') : t('Upcoming deadlines')">
    <template #header
      ><span class="text-xs text-muted tabular-nums">{{ list.length }}</span></template
    >
    <ul v-if="list.length">
      <SummaryRow v-for="task in list.slice(0, SHOWN)" :key="task.id" :task="task" />
    </ul>
    <p v-else class="px-3 py-4 text-xs text-subtle">
      {{ kind === 'overdue' ? t('Nothing of yours is overdue.') : t('Nothing of yours is due soon.') }}
    </p>
    <NuxtLink
      v-if="list.length > SHOWN"
      to="/my-tasks"
      class="block border-t px-3 py-2 text-xs font-medium text-primary hover:underline"
      >{{ t('All my tasks') }}</NuxtLink
    >
  </WidgetCard>
</template>
