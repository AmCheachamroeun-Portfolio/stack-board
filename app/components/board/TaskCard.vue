<script setup lang="ts">
import { CheckSquare, Ellipsis, ListTree, MessageSquare, OctagonAlert, Paperclip } from '@lucide/vue'
import type { TaskCard } from '#shared/types/models'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useTaskActions } from '~/features/tasks/actions'

const props = defineProps<{ task: TaskCard }>()
const { board, online, subtasks } = useProjectContext()
const progress = computed(() => subtasks.value.get(props.task.id))
const actions = useTaskActions()
const panel = useTaskPanel()
const key = computed(() => taskKey(board.value.project.key, props.task.number))
const labels = computed(() => board.value.labels.filter((l) => props.task.label_ids.includes(l.id)))
const menu = computed(() => actions.menu(props.task, { reorder: true }))

function onKey(event: KeyboardEvent) {
  if (event.target !== event.currentTarget) return
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    void panel.open(props.task.id)
  } else if (event.altKey && event.shiftKey && board.value.can_edit && event.key.startsWith('Arrow')) {
    event.preventDefault()
    if (event.key === 'ArrowUp') actions.step(props.task, -1)
    if (event.key === 'ArrowDown') actions.step(props.task, 1)
    if (event.key === 'ArrowLeft') actions.shift(props.task, -1)
    if (event.key === 'ArrowRight') actions.shift(props.task, 1)
    // The card is re-created in its new place a moment later, once the move is on screen. A timer, unlike
    // nextTick, runs after that, so the keyboard stays on the card for the next move.
    const id = props.task.id
    setTimeout(() => document.querySelector<HTMLElement>(`[data-id="${id}"] article`)?.focus())
  }
}
</script>

<template>
  <!-- Exactly one element at the root. The drag library moves DOM elements itself, and the context menu adds
       invisible placeholder nodes around the card: without this wrapper Vue loses track of a dragged card and
       leaves a copy behind in the column it came from. -->
  <div :data-id="task.id" class="rounded-lg">
    <ContextActions :items="menu">
      <article
        tabindex="0"
        :aria-label="`${key} ${task.title}`"
        :aria-keyshortcuts="
          board.can_edit ? 'Alt+Shift+ArrowUp Alt+Shift+ArrowDown Alt+Shift+ArrowLeft Alt+Shift+ArrowRight' : undefined
        "
        class="group relative cursor-pointer rounded-lg bg-surface p-(--card-pad) shadow-card transition-shadow hover:shadow-raised"
        :class="panel.taskId.value === task.id && 'ring-2 ring-ring'"
        @click="panel.open(task.id)"
        @keydown="onKey"
      >
        <div class="flex items-center gap-1.5 text-[0.6875rem] text-subtle">
          <TypeIcon :type="task.type" />
          <span class="tabular-nums">{{ key }}</span>
          <span
            v-if="task.blocked_by"
            class="inline-flex items-center gap-0.5 text-warning"
            :title="`Blocked by ${task.blocked_by} open task(s)`"
            ><OctagonAlert class="size-3" aria-hidden="true" />Blocked</span
          >
          <span class="ml-auto" @click.stop>
            <ActionMenu :items="menu" align="end">
              <UiButton
                variant="ghost"
                size="icon-sm"
                class="-my-1 -mr-1 size-5 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100"
                :aria-label="`Actions for ${key}`"
                ><Ellipsis
              /></UiButton>
            </ActionMenu>
          </span>
        </div>
        <p class="mt-1 line-clamp-3 leading-snug font-medium break-words" :class="task.completed_at && 'text-muted'">
          {{ task.title }}
        </p>
        <ul
          v-if="labels.length"
          class="mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5 text-[0.6875rem] text-muted"
          aria-label="Labels"
        >
          <li v-for="label in labels" :key="label.id" class="flex items-center gap-1">
            <span class="size-1.5 rounded-full" :style="{ background: colorVar(label.color) }" />{{ label.name }}
          </li>
        </ul>
        <div v-if="progress" class="mt-2 flex items-center gap-1.5 text-[0.6875rem] text-muted">
          <ListTree class="size-3 shrink-0" aria-hidden="true" />
          <span class="h-1 flex-1 overflow-hidden rounded-full bg-active" aria-hidden="true"
            ><span
              class="block h-full rounded-full bg-primary transition-[width] duration-200"
              :style="{ width: `${(progress.done / progress.total) * 100}%` }"
          /></span>
          <span class="tabular-nums"
            >{{ progress.done }}/{{ progress.total }}<span class="sr-only"> subtasks done</span></span
          >
        </div>
        <div class="mt-2 flex min-h-5 items-center gap-2.5 text-[0.6875rem] text-muted">
          <PriorityIcon :priority="task.priority" />
          <DueChip v-if="task.due_date" :due="task.due_date" :completed-at="task.completed_at" />
          <span v-if="task.checklist_total" class="inline-flex items-center gap-0.5 tabular-nums"
            ><CheckSquare class="size-3" aria-hidden="true" />{{ task.checklist_done }}/{{ task.checklist_total
            }}<span class="sr-only"> checklist items done</span></span
          >
          <span v-if="task.comment_count" class="inline-flex items-center gap-0.5 tabular-nums"
            ><MessageSquare class="size-3" aria-hidden="true" />{{ task.comment_count
            }}<span class="sr-only"> comments</span></span
          >
          <span v-if="task.attachment_count" class="inline-flex items-center gap-0.5 tabular-nums"
            ><Paperclip class="size-3" aria-hidden="true" />{{ task.attachment_count
            }}<span class="sr-only"> attachments</span></span
          >
          <span class="ml-auto flex items-center gap-1.5">
            <span
              v-if="task.story_points !== null"
              class="rounded-sm bg-active px-1 font-medium tabular-nums"
              :title="`${task.story_points} story points`"
              >{{ task.story_points }}</span
            >
            <AvatarStack :ids="task.assignee_ids" :members="board.members" :online="online" />
          </span>
        </div>
      </article>
    </ContextActions>
  </div>
</template>
