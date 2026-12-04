<script setup lang="ts">
import { ChevronRight, Play, Plus, Square } from '@lucide/vue'
import type { TaskDetail } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { againstEstimate, formatClock, formatDuration } from '#shared/utils/time'
import { useProjectContext } from '~/features/projects/context'
import { useElapsed, useTaskTime, useTimeEntryActions, useTimerActions, type EntryInput } from '~/features/time/queries'

const props = defineProps<{ task: TaskDetail }>()
const { projectId, board } = useProjectContext()
const userId = useUserId()
const { dateStyle } = usePrefs()
const query = useTaskTime(computed(() => props.task.id))
const { timer, seconds } = useElapsed()
const controls = useTimerActions()
const entries = useTimeEntryActions()

const here = computed(() => timer.value?.task_id === props.task.id)
// The total includes this person's running clock; other people's are added when they stop.
const total = computed(() => (query.data.value?.total_seconds ?? 0) + (here.value ? seconds.value : 0))
const estimate = computed(() => againstEstimate(props.task.estimate_hours, total.value))
const canTrack = computed(() => board.value.can_edit && !props.task.archived_at)
const shown = ref(false)
const adding = ref(false)
// The table arrives with a migration; without it the section stays out of the way.
const missing = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST202')

async function add(value: EntryInput) {
  try {
    await entries.add.mutateAsync({ ...value, task_id: props.task.id, project_id: projectId.value })
    adding.value = false
    shown.value = true
  } catch {
    // The toast explains; the form keeps what was typed.
  }
}
</script>

<template>
  <section v-if="!missing" aria-labelledby="time-heading">
    <div class="flex flex-wrap items-center gap-2">
      <h3 id="time-heading" class="text-xs font-semibold">Time</h3>
      <span class="text-xs text-muted tabular-nums">
        {{ formatDuration(total) }} tracked
        <template v-if="estimate">
          · {{ formatDuration(estimate.estimate) }} estimated ·
          <span v-if="estimate.over" class="text-destructive">{{ formatDuration(estimate.over) }} over</span>
          <template v-else>{{ formatDuration(estimate.remaining) }} left</template>
        </template>
      </span>
      <span class="ml-auto flex items-center gap-1.5">
        <UiButton v-if="board.can_edit && !adding" variant="ghost" size="sm" @click="adding = true"
          ><Plus />Log time</UiButton
        >
        <UiButton
          v-if="here"
          size="sm"
          variant="primary"
          :loading="controls.stop.isPending.value"
          @click="controls.stop.mutate(timer!.id)"
          ><Square class="fill-current" />Stop
          <span class="tabular-nums" role="timer">{{ formatClock(seconds) }}</span></UiButton
        >
        <UiButton
          v-else-if="canTrack"
          size="sm"
          :loading="controls.start.isPending.value"
          @click="controls.start.mutate(task.id)"
          ><Play />Start timer</UiButton
        >
      </span>
    </div>
    <ProgressBar v-if="estimate" class="mt-1.5" :value="estimate.percent" label="Time used of the estimate" />
    <p v-if="canTrack && timer && !here" class="mt-1 text-[0.6875rem] text-subtle">
      Starting here stops the timer on
      {{ timer.project_key ? `${timer.project_key}-${timer.task_number}` : 'another task' }}.
    </p>
    <TimeEntryForm
      v-if="adding"
      class="mt-1.5"
      label="Log time"
      :saving="entries.add.isPending.value"
      @save="add"
      @cancel="adding = false"
    />
    <p v-if="query.error.value" class="mt-1 text-xs text-destructive" role="alert">
      Time could not be loaded.
      <button type="button" class="underline" @click="query.refetch()">Retry</button>
    </p>
    <template v-else-if="query.data.value?.entries.length">
      <button
        type="button"
        class="mt-1 flex items-center gap-1 rounded-md text-xs text-muted hover:text-foreground"
        :aria-expanded="shown"
        @click="shown = !shown"
      >
        <ChevronRight class="size-3.5 transition-transform" :class="shown && 'rotate-90'" aria-hidden="true" />
        History and contributions
      </button>
      <div v-if="shown" class="mt-1">
        <p v-if="query.data.value.people.length > 1" class="text-xs text-muted">
          <template v-for="(person, i) in query.data.value.people" :key="person.user_id ?? 'former'"
            ><template v-if="i"> · </template>{{ person.full_name ?? 'Former member' }}
            <span class="font-medium text-foreground tabular-nums">{{ formatDuration(person.seconds) }}</span></template
          >
        </p>
        <ul aria-label="Time entries" class="mt-1 divide-y">
          <TimeEntryRow
            v-for="entry in query.data.value.entries"
            :key="entry.id"
            :entry="entry"
            :name="`time entry of ${formatDuration(entry.duration_seconds ?? 0)}`"
            :can-edit="board.can_edit && entry.user_id === userId"
            :can-delete="(board.can_edit && entry.user_id === userId) || board.can_manage"
          >
            <p class="truncate text-xs">
              {{ entry.full_name ?? 'Former member' }}
              <span class="text-subtle">· {{ formatDate(entry.work_date, dateStyle) }}</span>
            </p>
          </TimeEntryRow>
        </ul>
      </div>
    </template>
  </section>
</template>
