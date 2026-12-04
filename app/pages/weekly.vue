<script setup lang="ts">
import { CalendarRange, ChevronLeft, ChevronRight } from '@lucide/vue'
import { format, parseISO } from 'date-fns'
import { formatNumber, localizeDigits, t, tp } from '#shared/utils/i18n'
import { formatDuration, weekDays } from '#shared/utils/time'
import { useWeeklySummary } from '~/features/summary/queries'
import { useWorkspace } from '~/features/workspaces/queries'

useHead({ title: () => t('Weekly summary') })
const { id, workspace } = useWorkspace()
const today = useToday()
const shift = ref(0)
const days = computed(() => weekDays(today.value, shift.value))
const query = useWeeklySummary(
  id,
  computed(() => days.value[0]!),
  computed(() => days.value[6]!),
)
const data = computed(() => query.data.value)
const range = computed(
  () => localizeDigits(`${format(parseISO(days.value[0]!), 'd MMM')} – ${format(parseISO(days.value[6]!), 'd MMM yyyy')}`),
)
const completedChange = computed(() => {
  const change = (data.value?.completed.count ?? 0) - (data.value?.completed.previous ?? 0)
  if (!change) return t('Same as the week before')
  return change > 0
    ? t('{count} more than the week before', { count: change })
    : t('{count} fewer than the week before', { count: -change })
})
const timeChange = computed(() =>
  t('{duration} the week before', { duration: formatDuration(data.value?.time.previous_seconds ?? 0) }),
)
const stats = computed(() => {
  const s = data.value
  if (!s) return []
  return [
    { label: t('Completed'), value: formatNumber(s.completed.count), note: completedChange.value },
    {
      label: t('Newly assigned'),
      value: formatNumber(s.assigned.count),
      note: tp(s.assigned.open, '{count} task open now', '{count} tasks open now'),
    },
    { label: t('Overdue now'), value: formatNumber(s.overdue.count), note: '', alert: s.overdue.count > 0 },
    { label: t('Due in the next 7 days'), value: formatNumber(s.upcoming.count), note: '' },
    { label: t('Time tracked'), value: formatDuration(s.time.seconds), note: timeChange.value },
  ]
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="truncate font-semibold">{{ t('Weekly summary') }}</h1>
      <template #actions>
        <UiButton variant="ghost" size="icon" :aria-label="t('Previous week')" @click="shift--"
          ><ChevronLeft
        /></UiButton>
        <UiButton size="sm" :disabled="shift === 0" @click="shift = 0">{{ t('This week') }}</UiButton>
        <UiButton variant="ghost" size="icon" :aria-label="t('Next week')" :disabled="shift >= 0" @click="shift++"
          ><ChevronRight
        /></UiButton>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <EmptyState
        v-if="isMissingFeature(query.error.value)"
        :icon="CalendarRange"
        :title="t('Not available yet')"
        :description="t('This needs a database update that has not been applied.')"
      />
      <ErrorState v-else-if="query.error.value && !data" :error="query.error.value" @retry="query.refetch()" />
      <div v-else-if="!data" class="mx-auto flex max-w-5xl flex-col gap-3" role="status" :aria-label="t('Loading')">
        <UiSkeleton class="h-24" /><UiSkeleton class="h-64" />
      </div>
      <div v-else class="mx-auto flex max-w-5xl flex-col gap-4 pb-8">
        <header>
          <h2 class="font-semibold">{{ range }}</h2>
          <p class="text-xs text-muted">
            {{ t('Your own work in {workspace}.', { workspace: workspace?.name ?? '' }) }}
          </p>
        </header>
        <dl class="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-2">
          <div v-for="stat in stats" :key="stat.label" class="rounded-xl bg-surface px-3 py-2.5 shadow-card">
            <dt class="text-xs text-muted">{{ stat.label }}</dt>
            <dd class="text-lg font-semibold tabular-nums" :class="stat.alert && 'text-destructive'">
              {{ stat.value }}
            </dd>
            <dd v-if="stat.note" class="text-[0.6875rem] text-subtle">{{ stat.note }}</dd>
          </div>
        </dl>
        <div class="grid items-start gap-4 lg:grid-cols-2">
          <SummaryTaskList
            :title="t('Completed')"
            :count="data.completed.count"
            :tasks="data.completed.tasks"
            :empty="t('Nothing was completed in this week.')"
          />
          <SummaryTaskList
            :title="t('Newly assigned')"
            :count="data.assigned.count"
            :tasks="data.assigned.tasks"
            :empty="t('Nothing was assigned to you in this week.')"
          />
          <SummaryTaskList
            :title="t('Overdue now')"
            :count="data.overdue.count"
            :tasks="data.overdue.tasks"
            :empty="t('Nothing of yours is overdue.')"
          />
          <SummaryTaskList
            :title="t('Due in the next 7 days')"
            :count="data.upcoming.count"
            :tasks="data.upcoming.tasks"
            :empty="t('Nothing of yours is due soon.')"
          />
          <WidgetCard :title="t('Time tracked')">
            <template #header>
              <NuxtLink to="/time" class="ml-auto text-xs font-medium text-primary hover:underline">{{
                t('Open time')
              }}</NuxtLink>
            </template>
            <DayBars class="p-3" :days="days" :seconds="data.time.days" />
          </WidgetCard>
          <WidgetCard :title="t('Project activity')">
            <p v-if="!data.projects.length" class="px-3 py-4 text-xs text-subtle">
              {{ t('No changes were recorded in this week.') }}
            </p>
            <ul v-else>
              <li v-for="project in data.projects" :key="project.id" class="border-b last:border-b-0">
                <NuxtLink :to="`/p/${project.id}/overview`" class="flex items-center gap-2 px-3 py-2 hover:bg-hover">
                  <span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(project.color) }" />
                  <span class="min-w-0 flex-1 truncate font-medium">{{ project.name }}</span>
                  <span class="text-right text-xs text-muted">
                    {{ tp(project.changes, '{count} change', '{count} changes') }}
                    <span class="block text-[0.6875rem] text-subtle">{{
                      t('{mine} by you, {done} of your tasks completed', {
                        mine: project.by_me,
                        done: project.completed,
                      })
                    }}</span>
                  </span>
                </NuxtLink>
              </li>
            </ul>
          </WidgetCard>
        </div>
      </div>
    </div>
  </div>
</template>
