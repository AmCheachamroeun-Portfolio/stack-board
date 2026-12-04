<script setup lang="ts">
import { formatDate } from '#shared/utils/dates'
import { attention, UPCOMING_DAYS } from '#shared/utils/overview'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'

const SHOWN = 5
const { board } = useProjectContext()
const route = useRoute()
const { dateStyle } = usePrefs()
const lists = computed(() => {
  const { overdue, upcoming } = attention(board.value.tasks)
  return [
    { id: 'overdue', title: 'Overdue', tasks: overdue, tone: 'text-destructive' },
    { id: 'upcoming', title: `Due within ${UPCOMING_DAYS} days`, tasks: upcoming, tone: 'text-subtle' },
  ].filter((l) => l.tasks.length)
})
</script>

<template>
  <section class="rounded-xl bg-surface p-3 shadow-card sm:p-4" aria-labelledby="deadlines-heading">
    <h2 id="deadlines-heading" class="font-semibold">Deadlines</h2>
    <p v-if="!lists.length" class="mt-2 text-xs text-muted">Nothing overdue or due within {{ UPCOMING_DAYS }} days.</p>
    <div v-for="list in lists" :key="list.id" class="mt-2">
      <h3 class="text-xs font-medium text-muted">
        {{ list.title }} <span class="tabular-nums">({{ list.tasks.length }})</span>
      </h3>
      <ul class="mt-1 flex flex-col divide-y" :aria-label="list.title">
        <li v-for="t in list.tasks.slice(0, SHOWN)" :key="t.id" class="flex items-baseline gap-2 py-1 text-xs">
          <NuxtLink :to="{ query: { ...route.query, task: t.id } }" class="min-w-0 flex-1 truncate hover:underline"
            ><span class="text-subtle tabular-nums">{{ taskKey(board.project.key, t.number) }}</span>
            {{ t.title }}</NuxtLink
          >
          <span class="shrink-0 tabular-nums" :class="list.tone">{{ formatDate(t.due_date, dateStyle) }}</span>
        </li>
      </ul>
      <p v-if="list.tasks.length > SHOWN" class="text-[0.6875rem] text-subtle">
        And {{ list.tasks.length - SHOWN }} more.
      </p>
    </div>
  </section>
</template>
