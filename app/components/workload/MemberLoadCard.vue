<script setup lang="ts">
import { ArrowDownToLine, Check, ChevronDown, Gauge, Minus, SlidersHorizontal, TriangleAlert } from '@lucide/vue'
import { format, parseISO } from 'date-fns'
import { formatDate } from '#shared/utils/dates'
import { taskKey } from '#shared/utils/tasks'
import { t, msg, tp } from '#shared/utils/i18n'
import {
  daysOver,
  hoursText,
  isUnderAllocated,
  LOAD_STATUS,
  loadReasons,
  type LoadStatus,
  type MemberLoad,
} from '#shared/utils/workload'
import type { Workload } from '#shared/types/workload'
import type { RouteLocationRaw } from 'vue-router'

const SHOWN = 50
const props = defineProps<{
  load: MemberLoad
  projects: Workload['projects']
  /** One project is in view. */
  project: boolean
  mode: 'day' | 'week'
  open: boolean
  adjustable: boolean
  link: (projectId: string, taskId: string) => RouteLocationRaw
}>()
defineEmits<{ toggle: []; adjust: [] }>()
const { dateStyle } = usePrefs()

const STYLE: Record<LoadStatus, { icon: typeof Check; chip: string; bar: string }> = {
  over: { icon: TriangleAlert, chip: 'bg-active text-destructive', bar: 'bg-destructive' },
  near: { icon: Gauge, chip: 'bg-active text-warning', bar: 'bg-warning' },
  within: { icon: Check, chip: 'bg-primary-soft text-primary', bar: 'bg-primary' },
  idle: { icon: Minus, chip: 'bg-active text-muted', bar: 'bg-primary' },
}
const filled = (planned: number, capacity: number) =>
  capacity ? Math.min(100, (planned / capacity) * 100) : planned ? 100 : 0
const free = computed(() => props.load.capacity - props.load.planned)
const reasons = computed(() => loadReasons(props.load, props.project, props.mode))
const under = computed(() => isUnderAllocated(props.load))
// The period can add up while single days or weeks do not, so those are named next to the total.
const busy = computed(() => daysOver(props.load, props.mode))

function columnLabel(from: string, to: string) {
  if (props.mode === 'day') return format(parseISO(from), 'EEE d')
  return from === to
    ? format(parseISO(from), 'd MMM')
    : `${format(parseISO(from), 'd')}–${format(parseISO(to), 'd MMM')}`
}
const key = (projectId: string, number: number) =>
  taskKey(props.projects.find((p) => p.id === projectId)?.key ?? '', number)
const projectName = (id: string) => props.projects.find((p) => p.id === id)?.name ?? ''

const counts = computed(() =>
  [
    t('{count} open', { count: props.load.open }),
    props.load.overdue ? t('{count} overdue', { count: props.load.overdue }) : '',
    props.load.upcoming ? t('{count} due within 7 days', { count: props.load.upcoming }) : '',
    props.load.unestimated ? t('{count} without estimate', { count: props.load.unestimated }) : '',
  ]
    .filter(Boolean)
    .join(' · '),
)
const figures = computed(() => [
  [t('Open tasks'), String(props.load.open)],
  [t('In progress'), String(props.load.inProgress)],
  [t('Completed in period'), String(props.load.completed)],
  [t('Estimated, their share'), hoursText(props.load.estimated)],
  [t('Remaining, their share'), hoursText(props.load.remaining)],
  [t('Logged in period'), hoursText(props.load.tracked)],
  [t('No due date, not placed'), hoursText(props.load.undated)],
  [t('Falls outside period'), hoursText(props.load.outside)],
  [t('Past their estimate'), tp(props.load.overEstimate, '{count} task', '{count} tasks')],
])
const detailsId = useId()
/** Time logged on the whole task, by anyone, next to its whole estimate. */
function logged(task: MemberLoad['items'][number]['task']) {
  if (!task.tracked_seconds) return ''
  const spent = hoursText(task.tracked_seconds / 3600)
  return task.estimate_hours === null
    ? t('{hours} logged', { hours: spent })
    : t('{hours} logged of {estimate}', { hours: spent, estimate: hoursText(Number(task.estimate_hours)) })
}
</script>

<template>
  <article class="rounded-xl bg-surface p-3 shadow-card sm:p-4" :aria-label="load.member.full_name">
    <header class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <UserAvatar :name="load.member.full_name" :path="load.member.avatar_path" :size="24" />
      <h3 class="min-w-0 truncate font-semibold">{{ load.member.full_name }}</h3>
      <span
        class="flex items-center gap-1 rounded-sm px-1.5 text-[0.6875rem] font-medium"
        :class="STYLE[load.status].chip"
        :data-status="load.status"
        ><component :is="STYLE[load.status].icon" class="size-3" aria-hidden="true" />{{
          t(LOAD_STATUS[load.status])
        }}</span
      >
      <span
        v-if="under"
        class="flex items-center gap-1 rounded-sm border px-1.5 text-[0.6875rem] font-medium text-muted"
        data-under
        ><ArrowDownToLine class="size-3" aria-hidden="true" />{{ t('Under-allocated') }}</span
      >
      <div class="ml-auto flex items-center gap-1">
        <UiButton
          v-if="adjustable"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('Adjust {name}', { name: load.member.full_name })"
          @click="$emit('adjust')"
          ><SlidersHorizontal
        /></UiButton>
        <UiButton variant="ghost" size="sm" :aria-expanded="open" :aria-controls="detailsId" @click="$emit('toggle')"
          >{{ t('Details') }}<ChevronDown :class="open && 'rotate-180'"
        /></UiButton>
      </div>
    </header>
    <p class="mt-2 text-xs text-muted tabular-nums">
      <TransText :source="msg('{planned} planned of {capacity} available · {balance}')">
        <template #planned>
          <span class="font-semibold text-foreground">{{ hoursText(load.planned) }}</span>
        </template>
        <template #capacity>{{ hoursText(load.capacity) }}</template>
        <template #balance>
          <span :class="free < -0.005 ? 'font-semibold text-destructive' : ''">{{
            free < -0.005
              ? t('{hours} over', { hours: hoursText(-free) })
              : t('{hours} free', { hours: hoursText(Math.max(free, 0)) })
          }}</span>
        </template>
      </TransText>
      <template v-if="busy.count">
        · <span class="font-semibold text-destructive">{{ busy.text }}</span></template
      >
    </p>
    <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-active" aria-hidden="true">
      <div
        class="h-full rounded-full"
        :class="STYLE[load.status].bar"
        :style="{ width: `${filled(load.planned, load.capacity)}%` }"
      />
    </div>
    <p class="mt-1 text-xs text-subtle">{{ counts }}</p>

    <ul
      v-if="load.buckets.length"
      class="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1"
      :aria-label="
        mode === 'day'
          ? t('{name}, planned against available by day', { name: load.member.full_name })
          : t('{name}, planned against available by week', { name: load.member.full_name })
      "
    >
      <li
        v-for="b in load.buckets"
        :key="b.key"
        class="rounded-md border px-1.5 py-1"
        :class="b.status === 'over' ? 'border-destructive' : 'border-transparent bg-active'"
        :data-column="b.status"
      >
        <span class="block truncate text-[0.625rem] text-subtle">{{ columnLabel(b.from, b.to) }}</span>
        <span
          class="block text-[0.6875rem] tabular-nums"
          :class="b.status === 'over' ? 'font-semibold text-destructive' : ''"
        >
          <template v-if="!b.capacity && !b.planned">{{ t('Off') }}</template>
          <template v-else>{{ hoursText(b.planned) }} / {{ hoursText(b.capacity) }}</template>
          <span v-if="b.status === 'over'" class="sr-only"> {{ t('over capacity') }}</span>
        </span>
        <span class="mt-0.5 block h-1 overflow-hidden rounded-full bg-border" aria-hidden="true"
          ><span
            class="block h-full"
            :class="STYLE[b.status].bar"
            :style="{ width: `${filled(b.planned, b.capacity)}%` }"
        /></span>
      </li>
    </ul>

    <div v-if="open" :id="detailsId" class="mt-3 border-t pt-3">
      <template v-if="reasons.length">
        <h4 class="text-xs font-semibold">
          {{ load.status === 'over' ? t('Why they are over') : t('Worth knowing') }}
        </h4>
        <ul class="mt-1 list-disc pl-4 text-xs text-muted">
          <li v-for="r in reasons" :key="r">{{ r }}</li>
        </ul>
      </template>
      <dl class="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        <div v-for="[label, value] in figures" :key="label">
          <dt class="text-[0.6875rem] text-subtle">{{ label }}</dt>
          <dd class="text-xs font-medium tabular-nums">{{ value }}</dd>
        </div>
      </dl>
      <p v-if="!load.items.length" class="mt-3 text-xs text-subtle">{{ t('No open task is assigned to them.') }}</p>
      <ul v-else class="mt-3 flex flex-col divide-y" :aria-label="t('Their open tasks')">
        <li
          v-for="item in load.items.slice(0, SHOWN)"
          :key="item.task.id"
          class="flex flex-wrap items-baseline gap-x-2 py-1.5 text-xs"
        >
          <NuxtLink
            :to="link(item.task.project_id, item.task.id)"
            class="min-w-0 flex-1 basis-48 wrap-anywhere hover:underline"
            ><span class="text-subtle tabular-nums">{{ key(item.task.project_id, item.task.number) }}</span>
            {{ item.task.title }}</NuxtLink
          >
          <span v-if="!project" class="text-subtle">{{ projectName(item.task.project_id) }}</span>
          <span
            v-if="item.task.due_date"
            class="tabular-nums"
            :class="item.overdue ? 'text-destructive' : 'text-subtle'"
            >{{
              item.overdue
                ? t('Overdue {date}', { date: formatDate(item.task.due_date, dateStyle) })
                : t('Due {date}', { date: formatDate(item.task.due_date, dateStyle) })
            }}</span
          >
          <span v-else class="text-subtle">{{ t('No due date') }}</span>
          <span v-if="item.assignees > 1" class="text-subtle">{{
            t('shared by {count}', { count: item.assignees })
          }}</span>
          <span v-if="logged(item.task)" class="text-subtle tabular-nums">{{ logged(item.task) }}</span>
          <span v-if="item.overEstimate" class="text-warning">{{ t('past estimate') }}</span>
          <span class="w-24 text-right font-medium tabular-nums">{{
            item.remaining === null
              ? t('No estimate')
              : t('{planned} of {remaining}', {
                  planned: hoursText(item.planned),
                  remaining: hoursText(item.remaining),
                })
          }}</span>
        </li>
      </ul>
      <p v-if="load.items.length > SHOWN" class="mt-1 text-xs text-subtle">
        {{
          t('Showing {shown} of {total} tasks. The figures above include all of them.', {
            shown: SHOWN,
            total: load.items.length,
          })
        }}
      </p>
    </div>
  </article>
</template>
