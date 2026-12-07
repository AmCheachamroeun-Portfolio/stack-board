<script setup lang="ts">
import { Ellipsis, Link2, X } from '@lucide/vue'
import { useQueryClient } from '@tanstack/vue-query'
import { useEventListener } from '@vueuse/core'
import type { Json } from '#shared/types/database.types'
import { taskTitleSchema } from '#shared/schemas'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useTaskActions } from '~/features/tasks/actions'
import { useRecordTaskView } from '~/features/summary/queries'
import { queryKeys } from '~/features/queryKeys'
import { useTaskDetail } from '~/features/tasks/board'

const props = defineProps<{ taskId: string }>()
const { projectId, board, tasks } = useProjectContext()
const panel = useTaskPanel()
const actions = useTaskActions()
const query = useTaskDetail(computed(() => props.taskId))
const task = computed(() => (query.data.value?.project_id === projectId.value ? query.data.value : undefined))
// Deleted, or no longer visible to this person, while it was open.
const gone = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST116')
const { dateStyle, timeFormat } = usePrefs()
const { confirm } = useConfirm()
const root = ref<HTMLElement>()
const client = useQueryClient()
const historyOpen = ref(false)
const focused = ref(false)

const recordView = useRecordTaskView()
// Once per task opened, and only after it has loaded, so that a link without access records nothing.
watch(
  () => task.value?.id,
  (id) => {
    if (id) void recordView(id)
  },
  { immediate: true },
)

const title = ref('')
watch(
  () => task.value?.title,
  (value) => {
    if (value !== undefined && document.activeElement?.id !== 'task-title') title.value = value
  },
  { immediate: true },
)
async function saveTitle() {
  const parsed = taskTitleSchema.safeParse(title.value)
  if (!task.value || !parsed.success || parsed.data === task.value.title)
    return void (title.value = task.value?.title ?? '')
  await tasks.saveContent
    .mutateAsync({ id: task.value.id, version: task.value.content_version, title: parsed.data })
    .catch(() => {})
}

// The description is saved explicitly, against the version the user started editing.
const editing = ref<{ version: number } | null>(null)
const description = shallowRef<{ json: Json; text: string } | null>(null)
const editor = ref<{ reset: (v: Json | null) => void }>()
const commentDirty = ref(false)
const dirty = computed(() => !!description.value)
function onDescription(value: { json: Json; text: string; empty: boolean }) {
  editing.value ??= { version: task.value!.content_version }
  description.value = { json: value.empty ? null : value.json, text: value.text }
}
function discard() {
  description.value = null
  editing.value = null
  editor.value?.reset(task.value?.description ?? null)
}
async function saveDescription() {
  const draft = description.value
  if (!task.value || !draft) return
  try {
    const version = await tasks.saveContent.mutateAsync({
      id: task.value.id,
      version: editing.value!.version,
      description: draft.json,
      text: draft.text,
    })
    // Anything typed while the save was in flight stays a draft.
    if (description.value === draft) {
      description.value = null
      editing.value = null
    } else editing.value = { version }
  } catch {
    // Conflict: the toast explains. Keep the draft and let the next save target the newest version.
    await query.refetch()
    if (task.value) editing.value = { version: task.value.content_version }
  }
}
watch(
  () => task.value?.content_version,
  () => {
    if (!dirty.value) editor.value?.reset(task.value?.description ?? null)
    void client.invalidateQueries({ queryKey: queryKeys.descriptionHistory.of(projectId.value, props.taskId) })
  },
)

async function restoreDescription(value: {
  description: Json | null
  description_text: string
  expectedVersion: number
}) {
  if (!task.value || dirty.value || !board.value.can_edit || tasks.saveContent.isPending.value) return
  try {
    await tasks.saveContent.mutateAsync({
      id: task.value.id,
      version: value.expectedVersion,
      description: value.description,
      text: value.description_text,
    })
    historyOpen.value = false
  } catch {
    void query.refetch()
  }
}

const unsaved = () => dirty.value || commentDirty.value
const mayLeave = async () =>
  !unsaved() ||
  confirm({
    title: t('Discard unsaved changes?'),
    description: t('Your edits to this task have not been saved.'),
    confirmLabel: t('Discard'),
    destructive: true,
  })
onBeforeRouteUpdate((to, from) =>
  to.query.task === from.query.task && to.params.projectId === from.params.projectId ? true : mayLeave(),
)
onBeforeRouteLeave(() => mayLeave())
useEventListener('beforeunload', (event) => {
  if (unsaved()) event.preventDefault()
})
useEventListener('keydown', (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('[role="dialog"], [role="menu"]'))
    return
  if (focused.value) focused.value = false
  else void panel.close()
})
const returnTo = document.activeElement as HTMLElement | null
onMounted(() => root.value?.focus({ preventScroll: true }))
onBeforeUnmount(() => {
  if (root.value?.contains(document.activeElement)) returnTo?.focus({ preventScroll: true })
})

const card = computed(() => board.value.tasks.find((t) => t.id === props.taskId) ?? task.value)
</script>

<template>
  <aside
    ref="root"
    tabindex="-1"
    class="anim-sheet z-(--z-overlay) flex shrink-0 flex-col border-l bg-surface shadow-float outline-none max-lg:fixed max-lg:inset-y-0 max-lg:right-0 max-lg:w-full max-lg:max-w-xl max-lg:pt-[env(safe-area-inset-top)] max-lg:pr-[env(safe-area-inset-right)] max-lg:pb-[env(safe-area-inset-bottom)] lg:w-[30rem] xl:w-[34rem]"
    data-state="open"
    :aria-label="t('Task details')"
  >
    <header class="flex h-12 shrink-0 items-center gap-2 border-b px-4">
      <template v-if="task">
        <TypeIcon :type="task.type" />
        <span class="font-medium tabular-nums">{{ taskKey(board.project.key, task.number) }}</span>
        <span v-if="task.archived_at" class="text-xs text-warning"
          >{{ t('Archived') }}
          <button
            v-if="board.can_edit"
            type="button"
            class="text-primary underline"
            @click="tasks.update.mutate({ id: task.id, patch: { archived_at: null } })"
          >
            {{ t('Restore') }}
          </button></span
        >
      </template>
      <span class="ml-auto" />
      <UiButton v-if="task && !gone" variant="ghost" size="sm" :aria-pressed="focused" @click="focused = !focused">{{
        focused ? t('Exit focus mode') : t('Focus mode')
      }}</UiButton>
      <template v-if="card && !focused && !gone">
        <TaskBookmark v-if="!card.archived_at && !board.project.archived_at" :task-id="card.id" />
        <UiButton variant="ghost" size="icon" :aria-label="t('Copy task link')" @click="actions.copyLink(card)"
          ><Link2
        /></UiButton>
        <ActionMenu :items="actions.menu(card)" align="end"
          ><UiButton variant="ghost" size="icon" :aria-label="t('Task actions')"><Ellipsis /></UiButton
        ></ActionMenu>
      </template>
      <UiButton variant="ghost" size="icon" :aria-label="t('Close task')" @click="panel.close()"><X /></UiButton>
    </header>
    <ErrorState v-if="query.error.value && (!task || gone)" :error="query.error.value" @retry="query.refetch()" />
    <EmptyState v-else-if="query.data.value && !task" :title="t('This task belongs to another project')" />
    <div v-else-if="!task" class="flex flex-col gap-3 p-4" role="status" :aria-label="t('Loading task')">
      <UiSkeleton class="h-7 w-3/4" /><UiSkeleton class="h-40" /><UiSkeleton class="h-24" />
    </div>
    <div v-else class="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
      <textarea
        id="task-title"
        v-model="title"
        rows="1"
        maxlength="200"
        :readonly="!board.can_edit"
        :aria-label="t('Task title')"
        class="-mx-1.5 field-sizing-content shrink-0 w-[calc(100%+0.75rem)] resize-none rounded-md px-1.5 py-0.5 text-lg leading-snug font-semibold tracking-[-0.01em] outline-none hover:bg-hover focus:bg-hover"
        @blur="saveTitle"
        @keydown.enter.prevent="($event.target as HTMLTextAreaElement).blur()"
      />
      <UiButton
        v-if="focused && card && board.can_edit && !task.archived_at"
        class="self-start"
        size="sm"
        :loading="tasks.move.isPending.value"
        @click="actions.toggleComplete(card)"
        >{{ card.completed_at ? t('Reopen') : t('Mark as completed') }}</UiButton
      >
      <TaskProperties v-show="!focused" :task="task" />
      <TaskFields v-if="!focused" :task="task" />
      <TaskTime :task="task" />
      <TaskReminders v-if="!focused" :key="task.id" :task="task" />
      <TaskApprovals v-if="!focused" :key="task.id" :task="task" />
      <section aria-labelledby="description-heading">
        <div class="mb-1 flex items-center justify-between gap-2">
          <h3 id="description-heading" class="text-xs font-semibold">{{ t('Description') }}</h3>
          <UiButton v-if="!focused" size="sm" variant="ghost" @click="historyOpen = true">{{
            t('Description history')
          }}</UiButton>
        </div>
        <LazyTaskDescriptionHistory
          v-if="historyOpen && !focused"
          v-model:open="historyOpen"
          :task="task"
          :can-restore="board.can_edit && !dirty"
          :saving="tasks.saveContent.isPending.value"
          @restore="restoreDescription"
        />
        <LazyRichEditor
          v-if="board.can_edit || task.description"
          ref="editor"
          :content="task.description"
          :editable="board.can_edit"
          :members="board.members"
          :label="t('Description')"
          :placeholder="t('Add context, acceptance criteria, links…')"
          @change="onDescription"
          @submit="saveDescription"
        />
        <p v-else class="text-xs text-subtle">{{ t('No description.') }}</p>
        <div v-if="dirty" class="mt-1.5 flex items-center gap-1.5">
          <UiButton size="sm" variant="primary" :loading="tasks.saveContent.isPending.value" @click="saveDescription">{{
            t('Save')
          }}</UiButton>
          <UiButton size="sm" variant="ghost" @click="discard">{{ t('Discard') }}</UiButton>
          <span class="text-[0.6875rem] text-subtle">{{ t('⌘ Enter to save') }}</span>
        </div>
      </section>
      <TaskRelations :task="task" :focus="focused" />
      <TaskChecklist :task="task" />
      <TaskDevelopment v-if="!focused" :task="task" />
      <TaskAttachments v-if="!focused" :task="task" />
      <div v-show="!focused"><TaskComments :task="task" @dirty="commentDirty = $event" /></div>
      <p v-show="!focused" class="text-[0.6875rem] text-subtle">
        {{ t('Created {date}', { date: formatDateTime(task.created_at, dateStyle, timeFormat) }) }} ·
        {{ t('Updated {date}', { date: formatDateTime(task.updated_at, dateStyle, timeFormat) }) }}
      </p>
    </div>
  </aside>
</template>
