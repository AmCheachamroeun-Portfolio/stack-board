<script setup lang="ts">
import { ChevronLeft, ChevronRight, Clock, Download } from '@lucide/vue'
import { format, parseISO } from 'date-fns'
import { exportTime } from '#shared/utils/csv'
import { localizeDigits, t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { formatDuration, weekDays } from '#shared/utils/time'
import { useProjects } from '~/features/projects/queries'
import type { MyTimeEntry } from '#shared/types/time'
import { useElapsed, useMyTimePage } from '~/features/time/queries'
import { useWorkspace } from '~/features/workspaces/queries'
import { downloadCsv } from '~/utils/download'

useHead({ title: () => t('Time') })
const today = useToday()
const shift = ref(0)
const days = computed(() => weekDays(today.value, shift.value))
const { id: workspaceId, role } = useWorkspace()
const availableProjects = useProjects()
const project = ref('')
const cursors = ref<Pick<MyTimeEntry, 'work_date' | 'created_at' | 'id'>[]>([])
const cursor = computed(() => cursors.value.at(-1) ?? null)
const start = computed(() => days.value[0]!)
const end = computed(() => days.value[6]!)
watch(
  [start, end, project, workspaceId],
  () => {
    cursors.value = []
  },
  { flush: 'sync' },
)
watch(
  workspaceId,
  () => {
    project.value = ''
  },
  { flush: 'sync' },
)
const { query, fetchPage } = useMyTimePage(start, end, project, cursor)
const { timer, seconds } = useElapsed()
const report = computed(() => query.data.value)
const entries = computed(() => report.value?.entries ?? [])
// The running clock counts towards the day it was started on.
const runningDay = computed(() => (report.value?.running_id === timer.value?.id ? report.value?.running_day : null))
const dayTotal = (day: string) => (report.value?.days[day] ?? 0) + (runningDay.value === day ? seconds.value : 0)
const weekTotal = computed(() => days.value.reduce((sum, day) => sum + dayTotal(day), 0))
const peak = computed(() => Math.max(...days.value.map(dayTotal), 1))
const PAGE = 100
const shown = ref(PAGE)
watch([days, workspaceId, project], () => (shown.value = PAGE))
const visible = computed(() => entries.value.slice(0, shown.value))
const groups = computed(() =>
  [...days.value]
    .reverse()
    .map((day) => ({ day, entries: visible.value.filter((e) => e.work_date === day) }))
    .filter((g) => g.entries.length),
)
const label = (day: string, pattern = 'EEE d MMM') => localizeDigits(format(parseISO(day), pattern))
const projects = computed(() => report.value?.projects ?? [])
const finished = computed(() => entries.value.filter((e) => e.duration_seconds !== null))
// get_my_time returns at most this many entries.
const ENTRY_LIMIT = 1000
const exporting = ref(false)
const exportError = ref('')
watch([start, project, workspaceId], () => {
  exportError.value = ''
})
let disposed = false
onScopeDispose(() => {
  disposed = true
})
async function exportCsv() {
  if (exporting.value || !workspaceId.value) return
  const workspace = workspaceId.value
  const rangeStart = start.value
  const rangeEnd = end.value
  const projectId = project.value
  const rows = new Map<string, MyTimeEntry>()
  exporting.value = true
  exportError.value = ''
  try {
    let before = null as typeof cursor.value
    let pages = 0
    do {
      pages++
      const page = await fetchPage(workspace, rangeStart, rangeEnd, projectId, before)
      if (disposed || workspace !== workspaceId.value || rangeStart !== start.value || projectId !== project.value)
        return
      if (page.entry_count !== null && page.entry_count > 10000) {
        exportError.value = t('Choose a project to export up to 10,000 time entries.')
        return
      }
      for (const entry of page.entries) rows.set(entry.id, entry)
      before = page.next
    } while (before && pages < 100 && rows.size <= 10000)
    if (before || rows.size > 10000) {
      exportError.value = t('Choose a project to export up to 10,000 time entries.')
      return
    }
    downloadCsv(`time-${rangeStart}-${rangeEnd}.csv`, exportTime([...rows.values()]))
  } catch (error) {
    exportError.value = toMessage(error)
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('Time') }}</h1>
      <template #actions>
        <UiButton
          variant="ghost"
          size="icon"
          :aria-label="t('Export this week as CSV')"
          :title="t('Export this week as CSV')"
          :disabled="!finished.length && !cursors.length && !report?.next"
          :loading="exporting"
          @click="exportCsv"
          ><Download
        /></UiButton>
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
      <div class="mx-auto mb-3 max-w-3xl">
        <div class="flex flex-wrap items-center gap-2">
          <UiSelect v-model="project" class="w-44" :aria-label="t('Filter by project')">
            <option value="">{{ t('All projects') }}</option>
            <option v-for="item in availableProjects.data.value ?? []" :key="item.id" :value="item.id">
              {{ item.name }}
            </option>
          </UiSelect>
        </div>
      </div>
      <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
      <div
        v-else-if="!query.data.value"
        class="mx-auto flex max-w-3xl flex-col gap-2"
        role="status"
        :aria-label="t('Loading')"
      >
        <UiSkeleton class="h-28" /><UiSkeleton class="h-9" /><UiSkeleton class="h-9" />
      </div>
      <div v-else class="mx-auto flex max-w-3xl flex-col gap-3 pb-8">
        <LongTimerNotice />
        <p v-if="exportError" role="alert" class="text-xs text-destructive">{{ exportError }}</p>
        <p
          v-if="report?.entry_count === null && entries.length >= ENTRY_LIMIT"
          class="text-xs text-muted"
          role="status"
        >
          {{ t('Only the {count} most recent entries of this week are shown and totalled.', { count: ENTRY_LIMIT }) }}
        </p>
        <p
          v-else-if="!report?.next && !cursors.length && (report?.entry_count ?? 0) > entries.length"
          class="text-xs text-muted"
          role="status"
        >
          {{
            t('Totals include all {total} entries. History and CSV include the latest {shown}.', {
              total: report!.entry_count!,
              shown: entries.length,
            })
          }}
        </p>
        <section class="rounded-xl bg-surface p-4 shadow-card" aria-labelledby="week-heading">
          <div class="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <h2 id="week-heading" class="font-semibold">
              {{ label(days[0]!, 'd MMM') }} – {{ label(days[6]!, 'd MMM yyyy') }}
            </h2>
            <p class="text-xs text-muted">
              {{ t('Week') }}
              <span class="font-semibold text-foreground tabular-nums">{{ formatDuration(weekTotal) }}</span>
            </p>
            <p v-if="shift === 0" class="text-xs text-muted">
              {{ t('Today') }}
              <span class="font-semibold text-foreground tabular-nums">{{ formatDuration(dayTotal(today)) }}</span>
            </p>
          </div>
          <ul class="mt-3 grid grid-cols-7 gap-1.5" :aria-label="t('Time per day')">
            <li v-for="day in days" :key="day" class="flex flex-col items-center gap-1 text-[0.6875rem]">
              <span class="flex h-16 w-full items-end justify-center" aria-hidden="true"
                ><span
                  class="w-full max-w-8 rounded-t-sm bg-(--viz-1)"
                  :style="{ height: `${(dayTotal(day) / peak) * 100}%` }"
              /></span>
              <span :class="day === today ? 'font-semibold' : 'text-muted'">{{ label(day, 'EEE') }}</span>
              <span class="text-subtle tabular-nums">{{ dayTotal(day) ? formatDuration(dayTotal(day)) : '–' }}</span>
            </li>
          </ul>
        </section>
        <section
          v-if="projects.length > 1"
          class="rounded-xl bg-surface p-4 shadow-card"
          aria-labelledby="by-project-heading"
        >
          <h2 id="by-project-heading" class="mb-2 text-xs font-semibold">{{ t('By project') }}</h2>
          <BarList
            :label="t('Tracked time per project')"
            :rows="
              projects.map((p) => ({ id: p.id, label: p.name, value: p.seconds, text: formatDuration(p.seconds) }))
            "
          />
        </section>
        <div v-if="!groups.length" class="rounded-xl bg-surface shadow-card">
          <EmptyState
            :icon="Clock"
            :title="t('No time tracked this week')"
            :description="t('Open a task and start its timer, or log time you have already spent.')"
          />
        </div>
        <section v-for="group in groups" :key="group.day" :aria-label="label(group.day, 'EEEE d MMMM')">
          <h2 class="mb-1 flex justify-between px-1 text-xs font-semibold">
            <span>{{ label(group.day, 'EEEE d MMMM') }}</span>
            <span class="tabular-nums">{{ formatDuration(dayTotal(group.day)) }}</span>
          </h2>
          <ul class="divide-y rounded-xl bg-surface px-3 py-1 shadow-card">
            <TimeEntryRow
              v-for="entry in group.entries"
              :key="entry.id"
              :entry="entry"
              :name="t('time on {name}', { name: taskKey(entry.project_key, entry.task_number) })"
              :can-edit="role !== 'viewer'"
              :can-delete="role !== 'viewer'"
            >
              <NuxtLink :to="`/t/${entry.task_id}`" class="block truncate hover:underline">
                <span class="text-xs text-subtle tabular-nums">{{
                  taskKey(entry.project_key, entry.task_number)
                }}</span>
                {{ entry.task_title }}
              </NuxtLink>
              <p class="truncate text-[0.6875rem] text-subtle">{{ entry.project_name }}</p>
            </TimeEntryRow>
          </ul>
        </section>
        <div v-if="cursors.length || report?.next" class="flex items-center justify-center gap-3">
          <UiButton :disabled="!cursors.length" @click="cursors.pop()">{{ t('Previous page') }}</UiButton>
          <span class="text-xs text-subtle">{{ t('Page {count}', { count: cursors.length + 1 }) }}</span>
          <UiButton :disabled="!report?.next" @click="report?.next && cursors.push(report.next)">{{
            t('Next page')
          }}</UiButton>
        </div>
        <UiButton v-if="shown < entries.length" class="self-center" @click="shown += PAGE">
          {{ t('Show {count} more', { count: Math.min(PAGE, entries.length - shown) }) }}
        </UiButton>
      </div>
    </div>
  </div>
</template>
