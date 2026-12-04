<script setup lang="ts">
import { addDays, startOfISOWeek } from 'date-fns'
import { toDateKey } from '#shared/utils/dates'
import { t, tp } from '#shared/utils/i18n'
import { buildWorkload, hoursText, LOAD_STATUS, noFilters } from '#shared/utils/workload'
import { useWorkload } from '~/features/workload/queries'
import { useWorkspace } from '~/features/workspaces/queries'

/** The person's own plan for this week and the next, worked out exactly as on the workload page. */
const { id } = useWorkspace()
const userId = useUserId()
const today = toDateKey(new Date())
const monday = startOfISOWeek(new Date())
const from = ref(toDateKey(monday))
const to = ref(toDateKey(addDays(monday, 13)))
const query = useWorkload(
  computed(() => id.value ?? undefined),
  from,
  to,
  ref(null),
)
const load = computed(() => {
  if (!query.data.value || !userId.value) return null
  const filters = { ...noFilters(), member: userId.value }
  return (
    buildWorkload(query.data.value, { from: from.value, to: to.value, today, mode: 'week', project: false, filters })
      .members[0] ?? null
  )
})
</script>

<template>
  <WidgetCard v-if="!isMissingFeature(query.error.value)" :title="t('My workload')">
    <template #header>
      <NuxtLink to="/workload" class="ml-auto text-xs font-medium text-primary hover:underline">{{
        t('Workload')
      }}</NuxtLink>
    </template>
    <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
    <div v-else-if="!query.data.value" class="p-3"><UiSkeleton class="h-16" /></div>
    <p v-else-if="!load" class="px-3 py-4 text-xs text-subtle">{{ t('No work is planned for you.') }}</p>
    <div v-else class="p-3 text-xs">
      <p class="font-medium" :class="load.status === 'over' && 'text-destructive'">{{ t(LOAD_STATUS[load.status]) }}</p>
      <p class="mt-0.5 text-muted tabular-nums">
        {{
          t('{planned} planned of {capacity} available this week and next', {
            planned: hoursText(load.planned),
            capacity: hoursText(load.capacity),
          })
        }}
      </p>
      <ProgressBar
        class="mt-2"
        :value="load.capacity ? Math.min(100, Math.round((load.planned / load.capacity) * 100)) : 0"
        :label="t('Planned share of your available hours')"
      />
      <p v-if="load.unestimated" class="mt-1.5 text-subtle">
        {{ tp(load.unestimated, '{count} open task has no estimate.', '{count} open tasks have no estimate.') }}
      </p>
    </div>
  </WidgetCard>
</template>
