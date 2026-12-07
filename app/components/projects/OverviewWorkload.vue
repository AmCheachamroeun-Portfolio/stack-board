<script setup lang="ts">
import { addDays } from 'date-fns'
import { toDateKey } from '#shared/utils/dates'
import { t, msg } from '#shared/utils/i18n'
import { buildWorkload, byPressure, hoursText, noFilters } from '#shared/utils/workload'
import { useProjectContext } from '~/features/projects/context'
import { useWorkload } from '~/features/workload/queries'

const { projectId, board } = useProjectContext()
const today = toDateKey(new Date())
const until = toDateKey(addDays(new Date(), 13))
const query = useWorkload(
  computed(() => board.value.project.workspace_id),
  ref(today),
  ref(until),
  projectId,
)
const missing = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST202')

const figures = computed(() => {
  if (!query.data.value) return null
  const view = buildWorkload(query.data.value, {
    from: today,
    to: until,
    today,
    mode: 'week',
    project: true,
    filters: noFilters(),
  })
  const assigned = byPressure(view.members.filter((m) => m.open))
  return {
    planned: view.members.reduce((s, m) => s + m.planned, 0),
    capacity: view.members.reduce((s, m) => s + m.capacity, 0),
    over: assigned.filter((m) => m.status === 'over'),
    unestimated: view.unestimated.length,
    unassigned: view.unassigned.tasks.length,
  }
})
</script>

<template>
  <section
    v-if="!missing"
    class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
    aria-labelledby="overview-workload-heading"
  >
    <header class="flex flex-wrap items-center gap-2">
      <h2 id="overview-workload-heading" class="font-semibold">{{ t('Workload, next 2 weeks') }}</h2>
      <NuxtLink :to="`/p/${projectId}/workload`" class="ml-auto text-xs text-primary hover:underline">{{
        t('Details')
      }}</NuxtLink>
    </header>
    <p v-if="query.error.value && !query.data.value" class="mt-2 text-xs text-destructive" role="alert">
      {{ t('Workload could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="!figures" class="mt-2 h-10" />
    <template v-else>
      <p class="mt-2 text-xs text-muted tabular-nums">
        <TransText :source="msg('{planned} planned of {capacity} available')">
          <template #planned>
            <span class="font-semibold text-foreground">{{ hoursText(figures.planned) }}</span>
          </template>
          <template #capacity>{{ hoursText(figures.capacity) }}</template>
        </TransText>
      </p>
      <p v-if="figures.over.length" class="mt-1 text-xs">
        <span class="font-semibold text-destructive">{{ t('Over capacity:') }}</span>
        {{ figures.over.map((m) => m.member.full_name).join(', ') }}
      </p>
      <p v-else class="mt-1 text-xs text-muted">{{ t('Nobody is over capacity.') }}</p>
      <p v-if="figures.unestimated || figures.unassigned" class="mt-1 text-xs text-subtle tabular-nums">
        <template v-if="figures.unassigned">{{ t('{count} open unassigned', { count: figures.unassigned }) }}</template>
        <template v-if="figures.unassigned && figures.unestimated"> · </template>
        <template v-if="figures.unestimated">{{
          t('{count} open without estimate', { count: figures.unestimated })
        }}</template>
      </p>
    </template>
  </section>
</template>
