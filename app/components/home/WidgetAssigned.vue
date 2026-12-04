<script setup lang="ts">
import { SquareCheckBig } from '@lucide/vue'
import type { TaskSummary } from '#shared/types/models'
import { dueState } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { percent } from '#shared/utils/tasks'

const props = defineProps<{ tasks: TaskSummary[] }>()
const overdue = computed(() => props.tasks.filter((x) => dueState(x) === 'overdue'))
const upcoming = computed(() => props.tasks.filter((x) => ['today', 'upcoming'].includes(dueState(x))))
const open = computed(() => props.tasks.filter((x) => !x.completed_at))
const done = computed(() => props.tasks.length - open.value.length)
const focus = computed(() =>
  [...overdue.value, ...upcoming.value, ...open.value.filter((x) => !x.due_date)].slice(0, 12),
)
</script>

<template>
  <WidgetCard :title="t('Assigned to you')">
    <template #header>
      <p class="text-xs text-muted">
        {{ t('{count} open', { count: open.length })
        }}<span v-if="overdue.length" class="font-medium text-destructive">
          · {{ t('{count} overdue', { count: overdue.length }) }}</span
        ><span v-if="upcoming.length"> · {{ t('{count} with upcoming deadlines', { count: upcoming.length }) }}</span>
      </p>
      <NuxtLink to="/my-tasks" class="ml-auto text-xs font-medium text-primary hover:underline">{{
        t('All my tasks')
      }}</NuxtLink>
    </template>
    <ul v-if="focus.length">
      <SummaryRow v-for="task in focus" :key="task.id" :task="task" />
    </ul>
    <EmptyState
      v-else
      :icon="SquareCheckBig"
      :title="t('Nothing waiting on you')"
      :description="t('Tasks assigned to you show up here.')"
    />
    <footer v-if="tasks.length" class="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted">
      <span>{{ t('{done} of {count} completed', { done, count: tasks.length }) }}</span
      ><ProgressBar
        class="flex-1"
        :value="percent(done, tasks.length)"
        :label="t('Your completion progress, including work finished in the last 30 days')"
      /><span class="text-subtle">{{ t('last 30 days') }}</span>
    </footer>
  </WidgetCard>
</template>
