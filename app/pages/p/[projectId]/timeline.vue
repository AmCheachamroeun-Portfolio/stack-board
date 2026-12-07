<script setup lang="ts">
import { CalendarRange, CircleAlert, ListTodo, Milestone as MilestoneIcon } from '@lucide/vue'
import { useEventListener, useLocalStorage } from '@vueuse/core'
import type { TaskCard } from '#shared/types/models'
import { dueState, toDateKey } from '#shared/utils/dates'
import { t, msg } from '#shared/utils/i18n'
import {
  clusterMarkers,
  datedMilestones,
  MILESTONE_STATES,
  milestoneProgress,
  milestoneState,
  NO_TASKS,
  progressText,
} from '#shared/utils/milestones'
import { countFilters, groupTasks, taskKey } from '#shared/utils/tasks'
import {
  connector,
  DAY_WIDTH,
  isWeekend,
  reschedule,
  shortDate,
  spanOf,
  timelineHeader,
  timelineRange,
  toDay,
  type Box,
  type DragMode,
  type Span,
  type Zoom,
} from '#shared/utils/timeline'
import { useProjectContext } from '~/features/projects/context'
import { useDependencies } from '~/features/tasks/board'

const GROUP_HEIGHT = 28
/** Markers closer than this, in pixels, are drawn as one. */
const MARKER_GAP = 18
const ROW_HEIGHT = 36
const ZOOMS: [Zoom, string][] = [
  ['day', msg('Day')],
  ['week', msg('Week')],
  ['month', msg('Month')],
]

const { projectId, board, visible, tasks } = useProjectContext()
const ui = useUiStore()
const panel = useTaskPanel()
const view = computed(() => ui.view(projectId.value))
const dependencies = useDependencies(projectId)

const zoom = useLocalStorage<Zoom>('sb-timeline-zoom', 'week')
const width = computed(() => DAY_WIDTH[zoom.value] ?? DAY_WIDTH.week)
const today = toDay(toDateKey(new Date()))

const scheduled = computed(() => visible.value.filter((t) => spanOf(t)))
const unscheduled = computed(() => visible.value.filter((t) => !spanOf(t) && !t.completed_at))
const overdue = computed(() => scheduled.value.filter((t) => dueState(t) === 'overdue').length)
const milestones = computed(() => datedMilestones(board.value.milestones, view.value.filters.milestone))
const range = computed(() =>
  timelineRange(
    [
      ...scheduled.value.map((t) => spanOf(t)!),
      ...milestones.value.map((m) => ({
        start: toDay(m.target_date),
        end: toDay(m.target_date),
        kind: 'due' as const,
      })),
    ],
    today,
    zoom.value,
  ),
)
const days = computed(() => range.value.to - range.value.from + 1)
const header = computed(() => timelineHeader(range.value.from, range.value.to, zoom.value))
const x = (day: number) => (day - range.value.from) * width.value

const progress = computed(() => milestoneProgress(board.value.tasks))
const markers = computed(() => {
  const inside = milestones.value.filter((m) => {
    const day = toDay(m.target_date)
    return day >= range.value.from && day <= range.value.to
  })
  const clusters = clusterMarkers(inside, (m) => x(toDay(m.target_date)) + width.value / 2, MARKER_GAP)
  return clusters.map((cluster, index) => {
    const first = cluster.items[0]!
    const states = cluster.items.map((m) => milestoneState(m))
    const room = (clusters[index + 1]?.at ?? days.value * width.value) - cluster.at - 22
    return {
      id: first.id,
      at: cluster.at,
      // A group takes the most urgent of its states.
      state: states.includes('late') ? 'late' : states.every((s) => s === 'completed') ? 'completed' : 'open',
      text: cluster.items.length > 1 ? t('{count} milestones', { count: cluster.items.length }) : first.name,
      room: room >= 36 ? Math.min(room, 160) : 0,
      label: cluster.items
        .map((m) =>
          t('Milestone {name}, target {date}, {state}, {progress}', {
            name: m.name,
            date: shortDate(toDay(m.target_date)),
            state: t(MILESTONE_STATES[milestoneState(m)]).toLowerCase(),
            progress: progressText(progress.value.get(m.id) ?? NO_TASKS).toLowerCase(),
          }),
        )
        .join('; '),
    }
  })
})
const showMilestone = (id: string) => navigateTo({ path: `/p/${projectId.value}/milestones`, query: { m: id } })

type Row =
  | { kind: 'group'; key: string; top: number; label: string; count: number }
  | { kind: 'task'; key: string; top: number; task: TaskCard }

const rows = computed(() => {
  const list: Row[] = []
  let top = 0
  const grouped = view.value.group !== 'none'
  for (const group of groupTasks(scheduled.value, view.value.group, board.value)) {
    if (!group.tasks.length) continue
    if (grouped) {
      list.push({ kind: 'group', key: group.id, top, label: group.label, count: group.tasks.length })
      top += GROUP_HEIGHT
    }
    // Without a chosen sort order a timeline reads best from the earliest date down.
    const items =
      view.value.sort === 'manual'
        ? [...group.tasks].sort((a, b) => spanOf(a)!.start - spanOf(b)!.start || spanOf(a)!.end - spanOf(b)!.end)
        : group.tasks
    for (const task of items) {
      list.push({ kind: 'task', key: `${group.id}:${task.id}`, top, task })
      top += ROW_HEIGHT
    }
  }
  return { list, height: top }
})

/* ── Rescheduling ───────────────────────────────────────────────────────── */
// Nothing is written while dragging; one update is sent on release.
const drag = ref<{ id: string; mode: DragMode; x: number; days: number; moved: boolean } | null>(null)
let ignoreClick = false

/** The task as drawn: with the dates it would get if the pointer were released now. */
function drawn(task: TaskCard): TaskCard {
  const d = drag.value
  return d?.id === task.id ? { ...task, ...reschedule(task, d.mode, d.days) } : task
}

function change(task: TaskCard, mode: DragMode, by: number) {
  const patch = reschedule(task, mode, by)
  if (patch && board.value.can_edit) tasks.update.mutate({ id: task.id, patch })
}

function begin(event: PointerEvent, task: TaskCard, mode: DragMode) {
  ignoreClick = false
  // On touch screens a swipe scrolls the chart; dates are changed in the task itself.
  if (!board.value.can_edit || event.button !== 0 || event.pointerType === 'touch') return
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  drag.value = { id: task.id, mode, x: event.clientX, days: 0, moved: false }
}
function dragTo(event: PointerEvent) {
  const d = drag.value
  if (!d) return
  const distance = event.clientX - d.x
  d.moved ||= Math.abs(distance) > 3
  d.days = Math.round(distance / width.value)
}
function release(task: TaskCard) {
  const d = drag.value
  drag.value = null
  if (!d?.moved) return
  ignoreClick = true
  change(task, d.mode, d.days)
}
useEventListener('keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !drag.value) return
  drag.value = null
  ignoreClick = true
})
function open(id: string) {
  if (ignoreClick) ignoreClick = false
  else void panel.open(id)
}
const KEYS: Record<string, [DragMode, number]> = {
  ArrowLeft: ['move', -1],
  ArrowRight: ['move', 1],
  ArrowUp: ['end', 1],
  ArrowDown: ['end', -1],
}
function onKey(event: KeyboardEvent, task: TaskCard, row: string) {
  const action = KEYS[event.key]
  if (!action || !event.altKey || !event.shiftKey) return
  event.preventDefault()
  change(task, ...action)
  // A new date can change the row order, and an element that moves loses focus.
  focused.value = row
  setTimeout(() => scroller.value?.querySelector<HTMLElement>(`[data-row="${row}"]`)?.focus())
}

/* ── Drawing ────────────────────────────────────────────────────────────── */
function describeDates(span: Span) {
  if (span.kind === 'due') return t('due {date}, no start date', { date: shortDate(span.end) })
  if (span.kind === 'start') return t('starts {date}, no due date', { date: shortDate(span.start) })
  return t('{from} to {to}, {count} days', {
    from: shortDate(span.start),
    to: shortDate(span.end),
    count: span.end - span.start + 1,
  })
}

const scroller = useTemplateRef('scroller')
// The row last focused stays drawn wherever the chart is scrolled to, and so does a row being dragged.
const focused = ref<string | null>(null)
const nearby = useRowWindow(
  scroller,
  () => rows.value.list,
  (row) => row.key === focused.value || (row.kind === 'task' && row.task.id === drag.value?.id),
)

/** Everything a drawn row shows, worked out once. Rows keep their order while a bar is being dragged. */
const lines = computed(() =>
  nearby.value.map((row) => {
    if (row.kind === 'group') return row
    const shown = drawn(row.task)
    const span = spanOf(shown)!
    const state = dueState(shown)
    const key = taskKey(board.value.project.key, shown.number)
    const dates = describeDates(span)
    const length = (span.end - span.start + 1) * width.value
    const column = board.value.columns.find((c) => c.id === shown.column_id)
    return {
      ...row,
      shown,
      span,
      state,
      number: key,
      dates,
      inside: span.end >= range.value.from && span.start <= range.value.to,
      titled: length >= 96,
      // Narrower than this, the two resize handles would leave nothing to move the bar by.
      resizable: board.value.can_edit && length >= 24,
      label: [
        `${key} ${shown.title}: ${dates}`,
        state === 'overdue' ? t('overdue') : state === 'completed' ? t('completed') : '',
        shown.blocked_by ? t('blocked') : '',
      ]
        .filter(Boolean)
        .join(', '),
      style: { left: `${x(span.start)}px`, width: `${Math.max(length, 10)}px`, '--bar': colorVar(column?.color) },
    }
  }),
)

const links = computed(() => {
  const boxes = new Map<string, Box & { span: Span; done: boolean }>()
  // From every row, drawn or not, so a line can run to a task that is scrolled out of view.
  for (const row of rows.value.list) {
    if (row.kind !== 'task' || boxes.has(row.task.id)) continue
    const span = spanOf(drawn(row.task))!
    boxes.set(row.task.id, {
      span,
      done: !!row.task.completed_at,
      left: x(span.start),
      right: x(span.end + 1),
      middle: row.top + ROW_HEIGHT / 2,
    })
  }
  return (dependencies.data.value ?? []).flatMap((d) => {
    const from = boxes.get(d.blocking_task_id)
    const to = boxes.get(d.blocked_task_id)
    if (!from || !to) return []
    return [
      {
        key: `${d.blocking_task_id}:${d.blocked_task_id}`,
        path: connector(from, to),
        // The waiting task is planned to begin before the one it waits for is due to end.
        clash: !from.done && to.span.start <= from.span.end,
      },
    ]
  })
})

const grid = computed(() => {
  const w = width.value
  const line = (every: number) => `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${every}px)`
  if (zoom.value === 'month') return undefined
  if (zoom.value === 'week') return line(7 * w)
  // The range starts on a Monday, so the weekend is always the last two days of each stretch of seven.
  return `repeating-linear-gradient(to right, transparent 0 ${5 * w}px, var(--hover) ${5 * w}px ${7 * w}px), ${line(w)}`
})

/* ── Scrolling ──────────────────────────────────────────────────────────── */
const names = useTemplateRef('names')
function showToday() {
  const box = scroller.value
  if (box) box.scrollLeft = x(today) - (box.clientWidth - (names.value?.offsetWidth ?? 0)) / 4
}
// The chart appears once there is something to put on it.
watch(scroller, (element) => element && showToday(), { flush: 'post' })
watch(zoom, showToday, { flush: 'post' })
// When an earlier date widens the chart to the left, what is on screen stays where it is.
watch(
  () => [range.value.from, zoom.value] as const,
  ([from, scale], [before, previous]) => {
    if (scale === previous && scroller.value) scroller.value.scrollLeft += (before - from) * width.value
  },
  { flush: 'post' },
)

const filtered = computed(() => !!view.value.filters.text || countFilters(view.value.filters) > 0)
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-2 p-3 sm:p-4">
    <div class="flex flex-wrap items-center gap-2 text-xs">
      <div
        class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
        role="group"
        :aria-label="t('Zoom')"
      >
        <button
          v-for="[value, label] in ZOOMS"
          :key="value"
          type="button"
          class="rounded-md px-2.5 py-1 font-medium text-muted hover:text-foreground aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
          :aria-pressed="zoom === value"
          @click="zoom = value"
        >
          {{ t(label) }}
        </button>
      </div>
      <UiButton variant="ghost" size="sm" :disabled="!scheduled.length && !milestones.length" @click="showToday">{{
        t('Today')
      }}</UiButton>
      <p class="ml-auto flex items-center gap-3 text-subtle">
        <span v-if="overdue" class="flex items-center gap-1 font-semibold text-destructive"
          ><CircleAlert class="size-3.5" aria-hidden="true" />{{ t('{count} overdue', { count: overdue }) }}</span
        >
        <span class="tabular-nums">{{ t('{count} scheduled', { count: scheduled.length }) }}</span>
      </p>
    </div>
    <p class="sr-only">
      {{ t('Each task with a date is a bar. Press Enter to open it.')
      }}<template v-if="board.can_edit">
        {{
          t(
            'Hold Alt and Shift with the left or right arrow to move it by a day, or with up or down to change its due date.',
          )
        }}</template
      >
    </p>

    <EmptyState
      v-if="!visible.length && (filtered || !milestones.length)"
      :icon="ListTodo"
      :title="filtered ? t('No tasks match these filters') : t('No tasks yet')"
      :description="
        filtered ? t('Clear the filters to see everything.') : t('Create the first task to get this project moving.')
      "
    >
      <UiButton v-if="!filtered && board.can_edit" variant="primary" @click="ui.composer = {}">{{
        t('New task')
      }}</UiButton>
    </EmptyState>
    <EmptyState
      v-else-if="!scheduled.length && !milestones.length"
      :icon="CalendarRange"
      :title="t('Nothing is scheduled yet')"
      :description="t('Give a task a start date or a due date and it appears here.')"
    />
    <div
      v-else
      ref="scroller"
      class="min-h-48 flex-1 overflow-auto overscroll-x-contain rounded-xl bg-surface shadow-card [--names:16rem] max-sm:[--names:8.5rem]"
      role="region"
      :aria-label="t('Timeline')"
      tabindex="0"
    >
      <div class="min-w-full" :style="{ width: `calc(var(--names) + ${days * width}px)` }">
        <div class="sticky top-0 z-20 flex h-12 border-b bg-surface">
          <div
            ref="names"
            class="sticky left-0 z-10 flex w-(--names) shrink-0 items-end border-r bg-surface px-3 pb-1.5 text-[0.6875rem] font-semibold text-subtle"
          >
            {{ t('Task') }}
          </div>
          <div class="relative shrink-0 text-[0.6875rem]" :style="{ width: `${days * width}px` }" aria-hidden="true">
            <div
              v-for="segment in header.top"
              :key="segment.from"
              class="absolute top-0 flex h-6 items-center border-l font-semibold"
              :style="{ left: `${x(segment.from)}px`, width: `${segment.days * width}px` }"
            >
              <span class="sticky left-(--names) truncate px-1.5">{{ segment.label }}</span>
            </div>
            <div
              v-for="segment in header.bottom"
              :key="segment.from"
              class="absolute bottom-0 flex h-6 items-center overflow-hidden text-subtle tabular-nums"
              :class="[
                zoom === 'day' ? 'justify-center' : 'border-l px-1',
                zoom === 'day' && isWeekend(segment.from) && 'opacity-60',
                zoom === 'day' && segment.from === today && 'font-bold text-primary',
              ]"
              :style="{ left: `${x(segment.from)}px`, width: `${segment.days * width}px` }"
            >
              {{ segment.label }}
            </div>
          </div>
        </div>

        <div v-if="markers.length" class="sticky top-12 z-20 flex h-7 border-b bg-surface" data-milestones>
          <div
            class="sticky left-0 z-10 flex w-(--names) shrink-0 items-center gap-1.5 border-r bg-surface px-3 text-[0.6875rem] font-semibold text-subtle"
          >
            <MilestoneIcon class="size-3.5" aria-hidden="true" />{{ t('Milestones') }}
          </div>
          <div class="relative shrink-0" :style="{ width: `${days * width}px` }">
            <button
              v-for="marker in markers"
              :key="marker.id"
              type="button"
              class="milestone-marker absolute top-1 flex h-5 items-center gap-1.5 rounded-sm pr-1 text-[0.6875rem] font-medium hover:underline"
              :class="`is-${marker.state}`"
              :style="{ left: `${marker.at - 6}px` }"
              :aria-label="marker.label"
              :title="marker.label"
              data-milestone
              @click="showMilestone(marker.id)"
            >
              <span class="diamond mx-px size-2.5 shrink-0 rotate-45 rounded-[2px]" aria-hidden="true" />
              <span v-if="marker.room" class="truncate" :style="{ maxWidth: `${marker.room}px` }">{{
                marker.text
              }}</span>
            </button>
          </div>
        </div>

        <div class="relative" :style="{ height: `${rows.height}px` }">
          <div
            class="pointer-events-none absolute inset-y-0 left-(--names)"
            :style="{ width: `${days * width}px`, backgroundImage: grid }"
            aria-hidden="true"
          >
            <template v-if="zoom === 'month'">
              <span
                v-for="segment in header.bottom"
                :key="segment.from"
                class="absolute inset-y-0 border-l"
                :style="{ left: `${x(segment.from)}px` }"
              />
            </template>
            <span
              v-for="marker in markers"
              :key="marker.id"
              class="absolute inset-y-0 -translate-x-1/2 border-l border-dashed border-border-strong"
              :style="{ left: `${marker.at}px` }"
              data-milestone-line
            />
            <span
              class="absolute inset-y-0 z-1 w-0.5 -translate-x-1/2 bg-primary/70"
              data-today
              :style="{ left: `${x(today) + width / 2}px` }"
            />
          </div>

          <div
            v-for="row in lines"
            :key="row.key"
            class="absolute inset-x-0 flex border-b"
            :style="{ top: `${row.top}px`, height: `${row.kind === 'group' ? GROUP_HEIGHT : ROW_HEIGHT}px` }"
            @focusin="focused = row.key"
          >
            <h3 v-if="row.kind === 'group'" class="flex w-full items-center bg-sunken text-xs font-semibold">
              <span class="sticky left-0 z-10 flex gap-1.5 px-3"
                >{{ row.label }}<span class="font-normal text-subtle tabular-nums">{{ row.count }}</span></span
              >
            </h3>
            <template v-else>
              <!-- The bar carries the keyboard and screen reader access; the name takes over when there is no bar. -->
              <button
                type="button"
                class="sticky left-0 z-10 -mb-px flex w-(--names) shrink-0 items-center gap-1.5 border-r border-b bg-surface px-3 text-left text-xs hover:bg-elevated"
                :class="panel.taskId.value === row.task.id && 'font-semibold'"
                :tabindex="row.inside ? -1 : 0"
                :aria-hidden="row.inside || undefined"
                :aria-label="row.label"
                @click="panel.open(row.task.id)"
              >
                <CircleAlert v-if="row.state === 'overdue'" class="size-3.5 shrink-0 text-destructive" />
                <span class="shrink-0 text-subtle tabular-nums max-sm:hidden">{{ row.number }}</span>
                <span class="truncate" :class="row.task.completed_at && 'text-muted line-through'">{{
                  row.task.title
                }}</span>
              </button>
              <div class="relative shrink-0" :style="{ width: `${days * width}px` }">
                <button
                  v-if="row.inside"
                  type="button"
                  class="timeline-bar group absolute top-1.5 z-2 flex h-6 touch-pan-x touch-pan-y items-center rounded-md text-[0.6875rem] font-medium select-none"
                  :class="[
                    board.can_edit && 'cursor-grab',
                    drag?.id === row.task.id && 'cursor-grabbing shadow-raised',
                    row.span.kind !== 'range' && 'is-open-ended',
                    row.state === 'overdue' && 'is-overdue',
                    row.task.completed_at && 'opacity-55',
                  ]"
                  :style="row.style"
                  :data-row="row.key"
                  :data-start="row.shown.start_date ?? ''"
                  :data-due="row.shown.due_date ?? ''"
                  :aria-label="row.label"
                  :title="row.label"
                  @pointerdown="begin($event, row.task, 'move')"
                  @pointermove="dragTo"
                  @pointerup="release(row.task)"
                  @pointercancel="drag = null"
                  @lostpointercapture="drag = null"
                  @click="open(row.task.id)"
                  @keydown="onKey($event, row.task, row.key)"
                >
                  <span
                    v-if="row.resizable"
                    class="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize rounded-l-md group-hover:bg-(--bar)"
                    data-handle="start"
                    @pointerdown.stop="begin($event, row.task, 'start')"
                  />
                  <span v-if="row.titled" class="truncate px-2">{{ row.task.title }}</span>
                  <span
                    v-if="row.resizable"
                    class="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize rounded-r-md group-hover:bg-(--bar)"
                    data-handle="end"
                    @pointerdown.stop="begin($event, row.task, 'end')"
                  />
                </button>
                <span v-else class="absolute inset-y-0 flex items-center px-2 text-[0.6875rem] text-subtle">{{
                  row.dates
                }}</span>
              </div>
            </template>
          </div>

          <svg
            class="pointer-events-none absolute top-0 left-(--names) z-1 overflow-visible"
            :width="days * width"
            :height="rows.height"
            aria-hidden="true"
          >
            <path
              v-for="link in links"
              :key="link.key"
              :d="link.path"
              fill="none"
              stroke-width="1.25"
              :class="link.clash ? 'stroke-warning' : 'stroke-subtle'"
              :data-clash="link.clash || undefined"
              data-link
            />
          </svg>
        </div>
      </div>
    </div>

    <section v-if="unscheduled.length" class="shrink-0" :aria-label="t('Unscheduled tasks')">
      <h3 class="mb-1 text-xs font-semibold text-muted">
        {{ t('Unscheduled') }} <span class="font-normal text-subtle tabular-nums">{{ unscheduled.length }}</span>
      </h3>
      <ul class="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto p-px">
        <li v-for="task in unscheduled.slice(0, 60)" :key="task.id" class="max-w-64 min-w-0">
          <button
            type="button"
            class="flex w-full items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-xs shadow-card hover:bg-elevated"
            @click="panel.open(task.id)"
          >
            <span class="shrink-0 text-subtle tabular-nums">{{ taskKey(board.project.key, task.number) }}</span>
            <span class="truncate">{{ task.title }}</span>
          </button>
        </li>
        <li v-if="unscheduled.length > 60" class="self-center text-xs text-subtle">
          {{ t('and {count} more in the list view', { count: unscheduled.length - 60 }) }}
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.timeline-bar {
  color: var(--foreground);
  background: color-mix(in srgb, var(--bar) 22%, var(--surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bar) 55%, transparent);
}
/* Only one of the two dates is set. */
.timeline-bar.is-open-ended {
  box-shadow: none;
  border: 1px dashed color-mix(in srgb, var(--bar) 75%, transparent);
}
.timeline-bar.is-overdue {
  box-shadow: inset 0 0 0 1.5px var(--destructive);
  border-color: var(--destructive);
}
.milestone-marker .diamond {
  background: var(--foreground);
}
.milestone-marker.is-completed .diamond {
  background: var(--primary);
}
.milestone-marker.is-late .diamond {
  background: var(--destructive);
}
.milestone-marker:focus-visible {
  outline: 2px solid var(--ring);
}
.timeline-bar:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
}
</style>
