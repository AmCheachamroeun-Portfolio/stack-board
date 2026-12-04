<script setup lang="ts">
import type { CalendarOptions } from '@fullcalendar/core'
import kmLocale from '@fullcalendar/core/locales/km'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import listPlugin from '@fullcalendar/list'
import FullCalendar from '@fullcalendar/vue3'
import { CircleAlert } from '@lucide/vue'
import { dueState, toDateKey } from '#shared/utils/dates'
import { t, currentLocale } from '#shared/utils/i18n'
import { datedMilestones, milestoneState } from '#shared/utils/milestones'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'

const { projectId, board, visible, tasks } = useProjectContext()
const ui = useUiStore()
const panel = useTaskPanel()
// Seven columns are unreadable on a phone, so narrow screens get an agenda list instead of the grid.
const narrow = window.matchMedia('(max-width: 640px)').matches
const overdue = computed(() => visible.value.filter((t) => dueState(t) === 'overdue'))
const undated = computed(() => visible.value.filter((t) => !t.due_date && !t.completed_at).length)

const events = computed(() => [
  ...datedMilestones(board.value.milestones, ui.view(projectId.value).filters.milestone).map((m) => {
    const state = milestoneState(m)
    return {
      id: `milestone:${m.id}`,
      title: t('◆ Milestone: {name}', { name: m.name }),
      start: m.target_date,
      allDay: true,
      // A target date is changed on the milestone itself, never by a stray drag.
      editable: false,
      rank: 0,
      classNames: ['is-milestone', state === 'late' ? 'is-overdue' : '', state === 'completed' ? 'is-done' : ''],
    }
  }),
  ...visible.value
    .filter((t) => t.due_date)
    .map((t) => {
      const state = dueState(t)
      return {
        id: t.id,
        title: `${state === 'overdue' ? '! ' : ''}${taskKey(board.value.project.key, t.number)} ${t.title}`,
        start: t.due_date!,
        allDay: true,
        rank: 1,
        classNames: [state === 'overdue' ? 'is-overdue' : '', state === 'completed' ? 'is-done' : ''],
      }
    }),
])

const options = computed<CalendarOptions>(() => ({
  plugins: [dayGridPlugin, interactionPlugin, listPlugin],
  initialView: narrow ? 'listMonth' : 'dayGridMonth',
  headerToolbar: narrow
    ? { left: 'prev,next', center: 'title', right: 'listMonth,listWeek' }
    : { left: 'prev,next today', center: 'title', right: 'dayGridMonth,dayGridWeek' },
  buttonText: { today: t('Today'), month: t('Month'), week: t('Week'), listMonth: t('Month'), listWeek: t('Week') },
  noEventsContent: t('No deadlines in this period.'),
  locale: currentLocale() === 'km' ? kmLocale : 'en',
  firstDay: 1,
  height: '100%',
  dayMaxEvents: true,
  eventInteractive: true,
  editable: board.value.can_edit,
  eventDurationEditable: false,
  longPressDelay: 250,
  events: events.value,
  // Milestones head their day, so "+ more" never hides one behind tasks.
  eventOrder: 'rank,start,-duration,allDay,title',
  dateClick: (info) => {
    if (board.value.can_edit) ui.composer = { dueDate: info.dateStr }
  },
  eventClick: (info) => {
    const [kind, id] = info.event.id.split(':')
    if (kind === 'milestone') void navigateTo({ path: `/p/${projectId.value}/milestones`, query: { m: id } })
    else void panel.open(info.event.id)
  },
  eventDrop: (info) => {
    const task = board.value.tasks.find((t) => t.id === info.event.id)
    if (!task || !info.event.start) return info.revert()
    const due = toDateKey(info.event.start)
    // A start date can never be after the deadline.
    const patch = { due_date: due, ...(task.start_date && task.start_date > due ? { start_date: due } : {}) }
    tasks.update.mutate({ id: task.id, patch }, { onError: () => info.revert() })
  },
}))
</script>

<template>
  <div class="flex h-full min-h-0 flex-col gap-2 p-3 sm:p-4">
    <div v-if="overdue.length || undated" class="flex items-center gap-3 overflow-x-auto text-xs">
      <template v-if="overdue.length">
        <span class="flex shrink-0 items-center gap-1 font-semibold text-destructive"
          ><CircleAlert class="size-3.5" />{{ t('{count} overdue', { count: overdue.length }) }}</span
        >
        <button
          v-for="task in overdue.slice(0, 5)"
          :key="task.id"
          type="button"
          class="max-w-48 shrink-0 truncate rounded-md bg-surface px-2 py-0.5 shadow-card"
          @click="panel.open(task.id)"
        >
          {{ task.title }}
        </button>
      </template>
      <span v-if="undated" class="ml-auto shrink-0 text-subtle">{{
        t('{count} open without a due date', { count: undated })
      }}</span>
    </div>
    <p v-if="board.can_edit" class="sr-only">
      {{ t('Select a day to create a task. Drag a task to reschedule it, or open it and change its due date.') }}
    </p>
    <div class="min-h-96 flex-1 rounded-xl bg-surface p-2 shadow-card"><FullCalendar :options="options" /></div>
  </div>
</template>
