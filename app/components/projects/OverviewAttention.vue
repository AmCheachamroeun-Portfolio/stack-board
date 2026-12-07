<script setup lang="ts">
import { formatDate } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { attention, UPCOMING_DAYS } from '#shared/utils/overview'
import { taskKey } from '#shared/utils/tasks'
import { usePendingProjectApprovals } from '~/features/approvals/queries'
import { useProjectContext } from '~/features/projects/context'

const SHOWN = 5
const { board, projectId } = useProjectContext()
const approvals = usePendingProjectApprovals(projectId)
const route = useRoute()
const { dateStyle } = usePrefs()
const lists = computed(() => {
  const { overdue, upcoming } = attention(board.value.tasks)
  return [
    { id: 'overdue', title: t('Overdue'), tasks: overdue, tone: 'text-destructive' },
    {
      id: 'upcoming',
      title: t('Due within {days} days', { days: UPCOMING_DAYS }),
      tasks: upcoming,
      tone: 'text-subtle',
    },
  ].filter((l) => l.tasks.length)
})
</script>

<template>
  <section class="rounded-xl bg-surface p-3 shadow-card sm:p-4" aria-labelledby="deadlines-heading">
    <h2 id="deadlines-heading" class="font-semibold">{{ t('Deadlines') }}</h2>
    <p v-if="!lists.length" class="mt-2 text-xs text-muted">
      {{ t('Nothing overdue or due within {count} days.', { count: UPCOMING_DAYS }) }}
    </p>
    <div v-for="list in lists" :key="list.id" class="mt-2">
      <h3 class="text-xs font-medium text-muted">
        {{ list.title }} <span class="tabular-nums">({{ list.tasks.length }})</span>
      </h3>
      <ul class="mt-1 flex flex-col divide-y" :aria-label="list.title">
        <li v-for="item in list.tasks.slice(0, SHOWN)" :key="item.id" class="flex items-baseline gap-2 py-1 text-xs">
          <NuxtLink :to="{ query: { ...route.query, task: item.id } }" class="min-w-0 flex-1 truncate hover:underline"
            ><span class="text-subtle tabular-nums">{{ taskKey(board.project.key, item.number) }}</span>
            {{ item.title }}</NuxtLink
          >
          <span class="shrink-0 tabular-nums" :class="list.tone">{{ formatDate(item.due_date, dateStyle) }}</span>
        </li>
      </ul>
      <p v-if="list.tasks.length > SHOWN" class="text-[0.6875rem] text-subtle">
        {{ t('And {count} more.', { count: list.tasks.length - SHOWN }) }}
      </p>
    </div>
  </section>
  <section
    v-if="approvals.data.value?.length"
    class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
    aria-labelledby="pending-approvals-heading"
  >
    <h2 id="pending-approvals-heading" class="font-semibold">{{ t('Pending approvals') }}</h2>
    <ul class="mt-1 flex flex-col divide-y">
      <li v-for="{ task_id, tasks } in approvals.data.value" :key="task_id" class="py-1 text-xs">
        <NuxtLink
          v-if="tasks"
          :to="{ query: { ...route.query, task: task_id } }"
          class="block truncate hover:underline"
        >
          <span class="text-subtle tabular-nums">{{ taskKey(board.project.key, tasks.number) }}</span>
          {{ tasks.title }}
        </NuxtLink>
      </li>
    </ul>
  </section>
</template>
