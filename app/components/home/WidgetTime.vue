<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { formatDuration, weekDays } from '#shared/utils/time'
import { toDateKey } from '#shared/utils/dates'
import { useWeeklySummary } from '~/features/summary/queries'
import { useWorkspace } from '~/features/workspaces/queries'

const { id } = useWorkspace()
const days = weekDays(toDateKey(new Date()))
const query = useWeeklySummary(id, ref(days[0]!), ref(days[6]!))
const time = computed(() => query.data.value?.time)
</script>

<template>
  <WidgetCard v-if="!isMissingFeature(query.error.value)" :title="t('Time this week')">
    <template #header>
      <NuxtLink to="/time" class="ml-auto text-xs font-medium text-primary hover:underline">{{ t('Time') }}</NuxtLink>
    </template>
    <ErrorState v-if="query.error.value && !time" :error="query.error.value" @retry="query.refetch()" />
    <div v-else-if="!time" class="p-3"><UiSkeleton class="h-20" /></div>
    <div v-else class="p-3 text-xs">
      <p>
        <span class="text-base font-semibold tabular-nums">{{ formatDuration(time.seconds) }}</span>
        <span class="ml-2 text-muted">{{
          t('last week {duration}', { duration: formatDuration(time.previous_seconds) })
        }}</span>
      </p>
      <DayBars class="mt-2" :days="days" :seconds="time.days" />
    </div>
  </WidgetCard>
</template>
