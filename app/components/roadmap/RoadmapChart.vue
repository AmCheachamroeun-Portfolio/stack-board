<script setup lang="ts">
import { ChevronDown, ChevronRight, CircleAlert } from '@lucide/vue'
import { useElementSize, useEventListener, useScroll } from '@vueuse/core'
import type { Roadmap, RoadmapMilestone, RoadmapProject, RoadmapTask } from '#shared/types/roadmap'
import { dueState } from '#shared/utils/dates'
import { t, tp } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { clusterMarkers, milestoneState } from '#shared/utils/milestones'
import {
  DAY_WIDTH,
  isWeekend,
  reschedule,
  shortDate,
  spanOf,
  timelineHeader,
  toDay,
  type DragMode,
  type Span,
  type Zoom,
} from '#shared/utils/timeline'
import { useReschedule } from '~/features/roadmap/queries'

const props = defineProps<{
  data: Roadmap
  /** Projects to show; every project when empty. */
  chosen: string[]
  zoom: Zoom
  from: number
  to: number
  anchor: number
  today: number
}>()

const GROUP_HEIGHT = 32
const ROW_HEIGHT = 34
/** Rows this far outside the visible area are still drawn, so that scrolling does not show gaps. */
const OVERSCAN = 300
const MARKER_GAP = 18

const width = computed(() => DAY_WIDTH[props.zoom])
const days = computed(() => props.to - props.from + 1)
const header = computed(() => timelineHeader(props.from, props.to, props.zoom))
const x = (day: number) => (day - props.from) * width.value

const people = computed(() => props.data.members.map((m) => ({ ...m, role: 'member' as const, email: '' })))

const collapsed = ref(new Set<string>())
function toggle(id: string) {
  const next = new Set(collapsed.value)
  if (!next.delete(id)) next.add(id)
  collapsed.value = next
}

type Row =
  | {
      kind: 'project'
      key: string
      top: number
      project: RoadmapProject
      count: number
      milestones: RoadmapMilestone[]
    }
  | { kind: 'task'; key: string; top: number; task: RoadmapTask; project: RoadmapProject }

const inWindow = (m: RoadmapMilestone) =>
  !!m.target_date && toDay(m.target_date) >= props.from && toDay(m.target_date) <= props.to

const layout = computed(() => {
  const tasks = new Map<string, RoadmapTask[]>()
  for (const task of props.data.tasks) {
    const list = tasks.get(task.project_id)
    if (list) list.push(task)
    else tasks.set(task.project_id, [task])
  }
  const list: Row[] = []
  let top = 0
  let empty = 0
  for (const project of props.data.projects) {
    if (props.chosen.length && !props.chosen.includes(project.id)) continue
    const own = tasks.get(project.id) ?? []
    const milestones = props.data.milestones.filter((m) => m.project_id === project.id && inWindow(m))
    if (!own.length && !milestones.length) {
      empty += 1
      continue
    }
    list.push({ kind: 'project', key: project.id, top, project, count: own.length, milestones })
    top += GROUP_HEIGHT
    if (collapsed.value.has(project.id)) continue
    for (const task of own) {
      list.push({ kind: 'task', key: task.id, top, task, project })
      top += ROW_HEIGHT
    }
  }
  return { list, height: top, empty }
})

/* ── Only the rows near the screen are drawn ────────────────────────────── */
const scroller = useTemplateRef('scroller')
const names = useTemplateRef('names')
const { y } = useScroll(scroller)
const { height: viewport } = useElementSize(scroller)
const focused = ref<string | null>(null)
const visible = computed(() => {
  const above = y.value - OVERSCAN
  const below = y.value + (viewport.value || 800) + OVERSCAN
  // The focused row stays, so that scrolling with a wheel cannot throw keyboard focus away.
  return layout.value.list.filter((r) => r.key === focused.value || (r.top + GROUP_HEIGHT >= above && r.top <= below))
})

/* ── Rescheduling ───────────────────────────────────────────────────────── */
const save = useReschedule()
const drag = ref<{ id: string; mode: DragMode; x: number; days: number; moved: boolean } | null>(null)
let ignoreClick = false

const drawn = (task: RoadmapTask): RoadmapTask => {
  const d = drag.value
  return d?.id === task.id ? { ...task, ...reschedule(task, d.mode, d.days) } : task
}
function change(task: RoadmapTask, mode: DragMode, by: number) {
  const patch = reschedule(task, mode, by)
  // A save in progress changes the row's version; a second one would be refused, so it waits its turn.
  if (patch && !save.isPending.value) save.mutate({ task, patch })
}
function begin(event: PointerEvent, task: RoadmapTask, project: RoadmapProject, mode: DragMode) {
  ignoreClick = false
  // On touch screens a swipe scrolls the chart; dates are changed in the task itself.
  if (!project.can_edit || save.isPending.value || event.button !== 0 || event.pointerType === 'touch') return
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
function release(task: RoadmapTask) {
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
const open = (task: RoadmapTask) => navigateTo(`/p/${task.project_id}/timeline?task=${task.id}`)
function press(task: RoadmapTask) {
  if (ignoreClick) ignoreClick = false
  else void open(task)
}
const KEYS: Record<string, [DragMode, number]> = {
  ArrowLeft: ['move', -1],
  ArrowRight: ['move', 1],
  ArrowUp: ['end', 1],
  ArrowDown: ['end', -1],
}
function onKey(event: KeyboardEvent, task: RoadmapTask, project: RoadmapProject) {
  const action = KEYS[event.key]
  if (!action || !event.altKey || !event.shiftKey || !project.can_edit) return
  event.preventDefault()
  change(task, ...action)
}

/* ── Drawing ────────────────────────────────────────────────────────────── */
function describeDates(span: Span) {
  if (span.kind === 'due') return t('due {date}, no start date', { date: shortDate(span.end) })
  if (span.kind === 'start') return t('starts {date}, no due date', { date: shortDate(span.start) })
  return tp(span.end - span.start + 1, '{from} to {to}, {count} day', '{from} to {to}, {count} days', {
    from: shortDate(span.start),
    to: shortDate(span.end),
  })
}

function markersOf(milestones: RoadmapMilestone[]) {
  return clusterMarkers(
    milestones.map((m) => ({ ...m, target_date: m.target_date! })),
    (m) => x(toDay(m.target_date)) + width.value / 2,
    MARKER_GAP,
  ).map((cluster) => {
    const states = cluster.items.map((m) => milestoneState(m))
    return {
      id: cluster.items[0]!.id,
      at: cluster.at,
      state: states.includes('late') ? 'late' : states.every((s) => s === 'completed') ? 'completed' : 'open',
      label: cluster.items
        .map((m) => t('Milestone {name}, target {date}', { name: m.name, date: shortDate(toDay(m.target_date)) }))
        .join('; '),
    }
  })
}

const lines = computed(() =>
  visible.value.map((row) => {
    if (row.kind === 'project') return { ...row, markers: markersOf(row.milestones) }
    const shown = drawn(row.task)
    const span = spanOf(shown)!
    const state = dueState(shown)
    const number = taskKey(row.project.key, shown.number)
    const dates = describeDates(span)
    // A bar that runs past the loaded stretch is cut at its edge, where it has no handle.
    const start = Math.max(span.start, props.from)
    const end = Math.min(span.end, props.to)
    const length = (end - start + 1) * width.value
    return {
      ...row,
      shown,
      span,
      state,
      number,
      dates,
      inside: end >= start,
      titled: length >= 96,
      startHandle: row.project.can_edit && length >= 24 && span.start >= props.from,
      endHandle: row.project.can_edit && length >= 24 && span.end <= props.to,
      label: [
        `${number} ${shown.title}: ${dates}`,
        row.project.name,
        shown.column_name,
        state === 'overdue' ? t('overdue') : state === 'completed' ? t('completed') : '',
      ]
        .filter(Boolean)
        .join(', '),
      style: { left: `${x(start)}px`, width: `${Math.max(length, 10)}px`, '--bar': colorVar(row.project.color) },
    }
  }),
)

const grid = computed(() => {
  const w = width.value
  const line = (every: number) => `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${every}px)`
  if (props.zoom === 'month') return undefined
  if (props.zoom === 'week') return line(7 * w)
  // The stretch starts on a Monday, so the weekend is the last two days of each seven.
  return `repeating-linear-gradient(to right, transparent 0 ${5 * w}px, var(--hover) ${5 * w}px ${7 * w}px), ${line(w)}`
})

function show() {
  const box = scroller.value
  if (box) box.scrollLeft = x(props.anchor) - (box.clientWidth - (names.value?.offsetWidth ?? 0)) / 4
}
onMounted(show)
watch(() => [props.anchor, props.zoom] as const, show, { flush: 'post' })
defineExpose({ show })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-1.5">
    <p class="sr-only">
      {{
        t(
          'Each task with a date is a bar. Press Enter to open it. In projects you can edit, hold Alt and Shift with the left or right arrow to move it by a day, or with up or down to change its due date.',
        )
      }}
    </p>
    <div
      ref="scroller"
      class="min-h-48 flex-1 overflow-auto overscroll-x-contain rounded-xl bg-surface shadow-card [--names:17rem] max-sm:[--names:9rem]"
      role="region"
      :aria-label="t('Roadmap')"
      tabindex="0"
    >
      <div class="min-w-full" :style="{ width: `calc(var(--names) + ${days * width}px)` }">
        <div class="sticky top-0 z-20 flex h-12 border-b bg-surface">
          <div
            ref="names"
            class="sticky left-0 z-10 flex w-(--names) shrink-0 items-end border-r bg-surface px-3 pb-1.5 text-[0.6875rem] font-semibold text-subtle"
          >
            {{ t('Project and task') }}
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

        <div class="relative" :style="{ height: `${layout.height}px` }">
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
              v-if="today >= from && today <= to"
              class="absolute inset-y-0 z-1 w-0.5 -translate-x-1/2 bg-primary/70"
              data-today
              :style="{ left: `${x(today) + width / 2}px` }"
            />
          </div>

          <div
            v-for="row in lines"
            :key="row.key"
            class="absolute inset-x-0 flex border-b"
            :style="{ top: `${row.top}px`, height: `${row.kind === 'project' ? GROUP_HEIGHT : ROW_HEIGHT}px` }"
            @focusin="focused = row.key"
          >
            <template v-if="row.kind === 'project'">
              <h3 class="sticky left-0 z-10 flex w-(--names) shrink-0 border-r bg-sunken text-xs">
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-1.5 px-2 text-left font-semibold hover:bg-hover"
                  :aria-expanded="!collapsed.has(row.project.id)"
                  @click="toggle(row.project.id)"
                >
                  <ChevronRight v-if="collapsed.has(row.project.id)" class="size-3.5 shrink-0" aria-hidden="true" />
                  <ChevronDown v-else class="size-3.5 shrink-0" aria-hidden="true" />
                  <span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(row.project.color) }" />
                  <span class="truncate">{{ row.project.name }}</span>
                  <span class="font-normal text-subtle tabular-nums">{{ row.count }}</span>
                </button>
              </h3>
              <div class="relative shrink-0 bg-sunken" :style="{ width: `${days * width}px` }">
                <NuxtLink
                  v-for="marker in row.markers"
                  :key="marker.id"
                  :to="`/p/${row.project.id}/milestones?m=${marker.id}`"
                  class="milestone-marker absolute top-2 flex size-4 items-center justify-center rounded-sm"
                  :class="`is-${marker.state}`"
                  :style="{ left: `${marker.at - 8}px` }"
                  :aria-label="marker.label"
                  :title="marker.label"
                >
                  <span class="diamond size-2.5 rotate-45 rounded-[2px]" aria-hidden="true" />
                </NuxtLink>
              </div>
            </template>
            <template v-else>
              <button
                type="button"
                class="sticky left-0 z-10 -mb-px flex w-(--names) shrink-0 items-center gap-1.5 border-r border-b bg-surface pr-2 pl-7 text-left text-xs hover:bg-elevated max-sm:pl-3"
                :tabindex="row.inside ? -1 : 0"
                :aria-hidden="row.inside || undefined"
                :aria-label="row.label"
                @click="open(row.task)"
              >
                <CircleAlert v-if="row.state === 'overdue'" class="size-3.5 shrink-0 text-destructive" />
                <span class="shrink-0 text-subtle tabular-nums max-sm:hidden">{{ row.number }}</span>
                <span class="min-w-0 flex-1 truncate" :class="row.task.completed_at && 'text-muted line-through'">{{
                  row.task.title
                }}</span>
                <AvatarStack
                  class="shrink-0 max-sm:hidden"
                  :ids="row.task.assignee_ids"
                  :members="people"
                  :size="18"
                  :max="2"
                />
              </button>
              <div class="relative shrink-0" :style="{ width: `${days * width}px` }">
                <button
                  v-if="row.inside"
                  type="button"
                  class="timeline-bar group absolute top-1.5 z-2 flex h-5.5 touch-pan-x touch-pan-y items-center rounded-md text-[0.6875rem] font-medium select-none"
                  :class="[
                    row.project.can_edit && 'cursor-grab',
                    drag?.id === row.task.id && 'cursor-grabbing shadow-raised',
                    row.span.kind !== 'range' && 'is-open-ended',
                    row.state === 'overdue' && 'is-overdue',
                    row.task.completed_at && 'opacity-55',
                  ]"
                  :style="row.style"
                  :aria-label="row.label"
                  :title="row.label"
                  @pointerdown="begin($event, row.task, row.project, 'move')"
                  @pointermove="dragTo"
                  @pointerup="release(row.task)"
                  @pointercancel="drag = null"
                  @lostpointercapture="drag = null"
                  @click="press(row.task)"
                  @keydown="onKey($event, row.task, row.project)"
                >
                  <span
                    v-if="row.startHandle"
                    class="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize rounded-l-md group-hover:bg-(--bar)"
                    @pointerdown.stop="begin($event, row.task, row.project, 'start')"
                  />
                  <span v-if="row.titled" class="truncate px-2">{{ row.task.title }}</span>
                  <span
                    v-if="row.endHandle"
                    class="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize rounded-r-md group-hover:bg-(--bar)"
                    @pointerdown.stop="begin($event, row.task, row.project, 'end')"
                  />
                </button>
                <span v-else class="absolute inset-y-0 flex items-center px-2 text-[0.6875rem] text-subtle">{{
                  row.dates
                }}</span>
              </div>
            </template>
          </div>
        </div>
      </div>
    </div>
    <p v-if="layout.empty" class="text-xs text-subtle">
      {{
        tp(
          layout.empty,
          '{count} project has nothing dated in this period.',
          '{count} projects have nothing dated in this period.',
        )
      }}
    </p>
  </div>
</template>

<style scoped>
.timeline-bar {
  color: var(--foreground);
  background: color-mix(in srgb, var(--bar) 22%, var(--surface));
  box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bar) 55%, transparent);
}
.timeline-bar.is-open-ended {
  box-shadow: none;
  border: 1px dashed color-mix(in srgb, var(--bar) 75%, transparent);
}
.timeline-bar.is-overdue {
  box-shadow: inset 0 0 0 1.5px var(--destructive);
  border-color: var(--destructive);
}
.timeline-bar:focus-visible,
.milestone-marker:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 1px;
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
</style>
