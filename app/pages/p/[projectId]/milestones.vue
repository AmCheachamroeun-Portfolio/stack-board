<script setup lang="ts">
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  Ellipsis,
  List,
  ListPlus,
  Milestone as MilestoneIcon,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from '@lucide/vue'
import type { Milestone } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { t, tp } from '#shared/utils/i18n'
import {
  MILESTONE_STATES,
  milestoneProgress,
  milestoneState,
  NO_TASKS,
  progressText,
  sortMilestones,
  type MilestoneState,
} from '#shared/utils/milestones'
import { emptyFilters, taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useMilestoneActions } from '~/features/projects/milestones'
import type { MenuItem } from '~/utils/menu'

const SHOWN = 50
const { projectId, board } = useProjectContext()
const actions = useMilestoneActions(projectId)
const { confirm } = useConfirm()
const { dateStyle } = usePrefs()
const panel = useTaskPanel()
const ui = useUiStore()
const route = useRoute()

const all = computed(() => sortMilestones(board.value.milestones ?? []))
const archived = computed(() => all.value.filter((m) => m.archived_at).length)
const showArchived = ref(false)
const focused = computed(() => (typeof route.query.m === 'string' ? route.query.m : null))
const shown = computed(() => all.value.filter((m) => showArchived.value || !m.archived_at || m.id === focused.value))
const progress = computed(() => milestoneProgress(board.value.tasks))
const open = computed(() => all.value.filter((m) => !m.archived_at && !m.completed_at).length)
const completed = computed(() => all.value.filter((m) => !m.archived_at && m.completed_at).length)

const cards = computed(() =>
  shown.value.map((m) => {
    const state = milestoneState(m)
    return {
      milestone: m,
      state,
      progress: progress.value.get(m.id) ?? NO_TASKS,
      owner: board.value.members.find((p) => p.user_id === m.owner_id),
    }
  }),
)

const expanded = ref(new Set<string>())
function toggle(id: string) {
  const next = new Set(expanded.value)
  if (!next.delete(id)) next.add(id)
  expanded.value = next
}
const tasksOf = (id: string) =>
  board.value.tasks
    .filter((t) => t.milestone_id === id)
    .sort((a, b) => Number(!!a.completed_at) - Number(!!b.completed_at) || a.number - b.number)

// A marker on the timeline or calendar leads here: show that milestone with its tasks.
onMounted(() =>
  watch(
    focused,
    async (id) => {
      if (!id) return
      expanded.value = new Set(expanded.value).add(id)
      await nextTick()
      document.getElementById(`milestone-${id}`)?.scrollIntoView({ block: 'nearest' })
    },
    { immediate: true },
  ),
)

const editing = ref<{ milestone: Milestone | null } | null>(null)
const choosing = ref<string | null>(null)
const chosen = computed(() => all.value.find((m) => m.id === choosing.value))

async function finish(m: Milestone, remaining: number) {
  if (m.completed_at) return actions.update.mutate({ id: m.id, patch: { completed_at: null } })
  if (
    remaining &&
    !(await confirm({
      title: t('Complete {name}?', { name: m.name }),
      description: tp(
        remaining,
        '{count} task is still open. They stay as they are.',
        '{count} tasks are still open. They stay as they are.',
      ),
      confirmLabel: t('Complete milestone'),
    }))
  )
    return
  actions.update.mutate({ id: m.id, patch: { completed_at: new Date().toISOString() } })
}
async function remove(m: Milestone, total: number) {
  if (
    await confirm({
      title: t('Delete {name}?', { name: m.name }),
      description: total
        ? tp(
            total,
            'Its {count} task is kept and no longer under a milestone. This cannot be undone.',
            'Its {count} tasks are kept and no longer under a milestone. This cannot be undone.',
          )
        : t('This cannot be undone.'),
      confirmLabel: t('Delete milestone'),
      destructive: true,
    })
  )
    actions.remove.mutate(m.id)
}
function showInList(id: string) {
  const view = ui.view(projectId.value)
  view.filters = { ...emptyFilters(), milestone: id }
  void navigateTo(`/p/${projectId.value}/list`)
}
const menu = (m: Milestone, total: number): MenuItem[] => [
  { label: t('Show tasks in the list view'), icon: List, onSelect: () => showInList(m.id) },
  ...(board.value.can_edit
    ? [
        {
          label: t('Edit'),
          icon: Pencil,
          onSelect: () => {
            editing.value = { milestone: m }
          },
        },
        {
          label: m.archived_at ? t('Restore') : t('Archive'),
          icon: m.archived_at ? ArchiveRestore : Archive,
          onSelect: () =>
            actions.update.mutate({
              id: m.id,
              patch: { archived_at: m.archived_at ? null : new Date().toISOString() },
            }),
        },
        { separator: true },
        { label: t('Delete'), icon: Trash2, danger: true, onSelect: () => void remove(m, total) },
      ]
    : []),
]
const TONE: Record<MilestoneState, string> = {
  completed: 'bg-primary-soft text-primary',
  late: 'bg-active text-destructive',
  open: 'bg-active text-muted',
  undated: 'bg-active text-muted',
  archived: 'bg-active text-subtle',
}
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <EmptyState
      v-if="!board.milestones"
      :icon="MilestoneIcon"
      :title="t('Milestones are not available yet')"
      :description="t('This database needs the milestones update before they can be used.')"
    />
    <EmptyState
      v-else-if="!all.length"
      :icon="MilestoneIcon"
      :title="t('No milestones yet')"
      :description="
        board.can_edit
          ? t('Gather tasks under a dated goal, such as a release, and follow how much of it is done.')
          : t('Nobody has added a milestone to this project.')
      "
    >
      <UiButton v-if="board.can_edit" variant="primary" @click="editing = { milestone: null }"
        ><Plus />{{ t('New milestone') }}</UiButton
      >
    </EmptyState>
    <div v-else class="mx-auto flex max-w-4xl flex-col gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <h2 class="font-semibold">{{ t('Milestones') }}</h2>
        <p class="text-xs text-subtle tabular-nums">
          {{ t('{open} open · {completed} completed', { open, completed }) }}
        </p>
        <label v-if="archived" class="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-muted">
          <UiCheckbox
            :model-value="showArchived"
            :label="t('Show archived')"
            @update:model-value="showArchived = $event === true"
          />
          {{ t('Show archived ({count})', { count: archived }) }}
        </label>
        <UiButton
          v-if="board.can_edit"
          size="sm"
          variant="primary"
          :class="archived ? undefined : 'ml-auto'"
          @click="editing = { milestone: null }"
          ><Plus />{{ t('New milestone') }}</UiButton
        >
      </div>

      <p v-if="!cards.length" class="rounded-xl bg-surface p-4 text-xs text-muted shadow-card">
        {{ t('Every milestone is archived.') }}
      </p>
      <article
        v-for="card in cards"
        :id="`milestone-${card.milestone.id}`"
        :key="card.milestone.id"
        class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
        :class="focused === card.milestone.id && 'ring-2 ring-ring'"
        :aria-label="card.milestone.name"
      >
        <header class="flex items-start gap-2">
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <h3 class="min-w-0 font-semibold wrap-anywhere">{{ card.milestone.name }}</h3>
              <span class="rounded-sm px-1.5 text-[0.6875rem] font-medium" :class="TONE[card.state]">{{
                t(MILESTONE_STATES[card.state])
              }}</span>
            </div>
            <p class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span v-if="card.milestone.target_date" class="tabular-nums">{{
                t('Target {date}', { date: formatDate(card.milestone.target_date, dateStyle) })
              }}</span>
              <span v-if="card.milestone.completed_at" class="tabular-nums">{{
                t('Completed {date}', { date: formatDate(card.milestone.completed_at, dateStyle) })
              }}</span>
              <span v-if="card.owner" class="flex items-center gap-1.5"
                ><UserAvatar :name="card.owner.full_name" :path="card.owner.avatar_path" :size="16" />{{
                  card.owner.full_name
                }}</span
              >
            </p>
          </div>
          <UiButton
            v-if="board.can_edit && !card.milestone.archived_at"
            size="sm"
            :variant="card.milestone.completed_at ? 'ghost' : 'secondary'"
            @click="finish(card.milestone, card.progress.remaining)"
          >
            <RotateCcw v-if="card.milestone.completed_at" /><Check v-else />{{
              card.milestone.completed_at ? t('Reopen') : t('Complete')
            }}
          </UiButton>
          <ActionMenu :items="menu(card.milestone, card.progress.total)" align="end"
            ><UiButton variant="ghost" size="icon-sm" :aria-label="t('{name} options', { name: card.milestone.name })"
              ><Ellipsis /></UiButton
          ></ActionMenu>
        </header>

        <p v-if="card.milestone.description" class="mt-2 text-xs whitespace-pre-line text-muted wrap-anywhere">
          {{ card.milestone.description }}
        </p>

        <div class="mt-3 flex items-center gap-3">
          <ProgressBar
            v-if="card.progress.percent !== null"
            class="flex-1"
            :value="card.progress.percent"
            :label="t('{name} progress', { name: card.milestone.name })"
          />
          <span v-else class="h-px flex-1 bg-border" aria-hidden="true" />
          <span class="text-xs text-muted tabular-nums">
            <template v-if="card.progress.percent !== null">{{ card.progress.percent }}% · </template>
            {{ progressText(card.progress) }}
            <template v-if="card.progress.total">
              · {{ t('{count} remaining', { count: card.progress.remaining }) }}</template
            >
          </span>
        </div>

        <div class="mt-2 flex flex-wrap items-center gap-2">
          <UiButton
            v-if="card.progress.total"
            variant="ghost"
            size="sm"
            :aria-expanded="expanded.has(card.milestone.id)"
            :aria-controls="`milestone-tasks-${card.milestone.id}`"
            @click="toggle(card.milestone.id)"
            ><ChevronDown :class="!expanded.has(card.milestone.id) && '-rotate-90'" />{{ t('Tasks') }}</UiButton
          >
          <UiButton
            v-if="board.can_edit && !card.milestone.archived_at"
            variant="ghost"
            size="sm"
            @click="choosing = card.milestone.id"
            ><ListPlus />{{ t('Add or remove tasks') }}</UiButton
          >
        </div>
        <ul
          v-if="expanded.has(card.milestone.id) && card.progress.total"
          :id="`milestone-tasks-${card.milestone.id}`"
          class="mt-1 border-t"
        >
          <li
            v-for="task in tasksOf(card.milestone.id).slice(0, SHOWN)"
            :key="task.id"
            class="border-b last:border-b-0"
          >
            <button
              type="button"
              class="flex min-h-8 w-full items-center gap-2 px-1 text-left text-xs hover:bg-hover"
              @click="panel.open(task.id)"
            >
              <span class="w-16 shrink-0 text-subtle tabular-nums">{{ taskKey(board.project.key, task.number) }}</span>
              <span class="min-w-0 flex-1 truncate" :class="task.completed_at && 'text-muted line-through'">{{
                task.title
              }}</span>
              <DueChip v-if="task.due_date && !task.completed_at" :due="task.due_date" />
              <AvatarStack :ids="task.assignee_ids" :members="board.members" :size="18" />
            </button>
          </li>
          <li v-if="card.progress.total > SHOWN" class="px-1 py-1 text-xs text-subtle">
            {{
              t('Showing {shown} of {total}. The list view shows them all.', {
                shown: SHOWN,
                total: card.progress.total,
              })
            }}
          </li>
        </ul>
      </article>
    </div>
    <LazyMilestoneDialog v-if="editing" :milestone="editing.milestone" @close="editing = null" />
    <LazyMilestoneTasksDialog v-if="chosen" :milestone="chosen" @close="choosing = null" />
  </div>
</template>
