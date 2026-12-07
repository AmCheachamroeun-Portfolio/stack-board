<script setup lang="ts">
import { ChevronDown, Pencil, Plus, SquareCheckBig } from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { PRIORITIES, TASK_TYPES, type Priority, type TaskType } from '#shared/constants'
import { taskTitleSchema } from '#shared/schemas'
import type { TaskSummary } from '#shared/types/models'
import type { DueState } from '#shared/utils/dates'
import { DUE_GROUPS, groupByDue } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useProjects } from '~/features/projects/queries'
import { queryKeys } from '~/features/queryKeys'
import { useWorkspace } from '~/features/workspaces/queries'

useHead({ title: () => t('My Tasks') })
const collection = ref<'assigned' | 'bookmarks' | 'recent'>('assigned')
const bucket = ref<DueState | ''>('')
const type = ref<TaskType | ''>('')
const from = ref('')
const through = ref('')
const page = ref(0)
const pageSize = 50
const search = ref('')
const priority = ref<Priority | ''>('')
const project = ref('')
const sort = ref<'due' | 'priority' | 'title' | 'recent'>('due')
const byProject = ref(false)
const today = useToday()
const { id: workspaceId, workspace, role } = useWorkspace()
const db = useDb()
const userId = useUserId()
const client = useQueryClient()
const workspaceProjects = useProjects()
const term = refDebounced(
  computed(() => search.value.trim()),
  250,
)
const invalidRange = computed(() => !!from.value && !!through.value && from.value > through.value)
watch(
  [workspaceId, collection, project, priority, sort, term, type, bucket, from, through, today],
  () => {
    page.value = 0
  },
  { flush: 'sync' },
)
watch(collection, (value) => {
  sort.value = value === 'recent' ? 'recent' : 'due'
  bucket.value = ''
})
const request = computed(() => ({
  user: userId.value,
  workspace: workspaceId.value,
  today: today.value,
  collection: collection.value,
  bucket: bucket.value,
  project: project.value,
  priority: priority.value,
  type: type.value,
  from: from.value,
  through: through.value,
  sort: sort.value,
  search: term.value,
  offset: page.value * pageSize,
}))
const query = useQuery({
  queryKey: computed(() => [...queryKeys.home.personal(collection.value), request.value] as const),
  enabled: () => !!userId.value && !!workspaceId.value && !invalidRange.value,
  queryFn: async ({ signal, queryKey }) => {
    const input = queryKey[3]
    return (await unwrap(
      db
        .rpc('get_personal_tasks', {
          p_workspace: input.workspace!,
          p_today: input.today,
          p_collection: input.collection,
          p_bucket: input.bucket,
          p_project: input.project || undefined,
          p_priority: input.priority || undefined,
          p_type: input.type || undefined,
          p_from: input.from || undefined,
          p_to: input.through || undefined,
          p_query: input.search,
          p_sort: input.sort,
          p_offset: input.offset,
        })
        .abortSignal(signal),
    )) as unknown as { tasks: TaskSummary[]; counts: Partial<Record<DueState, number>> }
  },
})
const hasMore = computed(() => (query.data.value?.tasks.length ?? 0) > pageSize)
const matching = computed(() => query.data.value?.tasks.slice(0, pageSize) ?? [])

const editableProjects = computed(() => {
  if (!workspace.value || workspace.value.archived_at || !role.value || role.value === 'viewer') return []
  return (workspaceProjects.data.value ?? []).filter((item) => !item.archived_at)
})
const editableIds = computed(() => new Set(editableProjects.value.map((item) => item.id)))
type TaskPlan = {
  id: string | null
  title: string
  projectId: string
  due: string
  priority: Priority
  originalDue: string | null
  originalPriority: Priority
}
const plan = ref<TaskPlan | null>(null)
const planError = ref('')
const planOpen = computed({
  get: () => !!plan.value,
  set: (open) => {
    if (!open) plan.value = null
  },
})
watch(workspaceId, () => {
  project.value = ''
  plan.value = null
})
function startPlan(task?: TaskSummary) {
  const destination =
    task?.project_id ?? (editableIds.value.has(project.value) ? project.value : editableProjects.value[0]?.id)
  if (!destination || !editableIds.value.has(destination)) return
  planError.value = ''
  plan.value = {
    id: task?.id ?? null,
    title: task?.title ?? '',
    projectId: destination,
    due: task?.due_date ?? '',
    priority: task?.priority ?? 'none',
    originalDue: task?.due_date ?? null,
    originalPriority: task?.priority ?? 'none',
  }
}
const savePlan = useMutation({
  meta: { silent: true },
  mutationFn: async (value: TaskPlan & { actor: string }) => {
    if (!value.id) {
      return unwrap(
        db.rpc('create_task', {
          p_project: value.projectId,
          p_title: value.title,
          p_due_date: value.due || undefined,
          p_priority: value.priority,
          p_assignees: [value.actor],
        }),
      )
    }
    const due = value.due || null
    const changedDue = due !== value.originalDue
    const changedPriority = value.priority !== value.originalPriority
    if (!changedDue && !changedPriority) return
    let update = db
      .from('tasks')
      .update({ ...(changedDue && { due_date: due }), ...(changedPriority && { priority: value.priority }) })
      .eq('project_id', value.projectId)
      .eq('id', value.id)
      .is('archived_at', null)
    if (changedDue)
      update = value.originalDue === null ? update.is('due_date', null) : update.eq('due_date', value.originalDue)
    if (changedPriority) update = update.eq('priority', value.originalPriority)
    const rows = await unwrap(update.select('id'))
    if (!rows.length) {
      void client.invalidateQueries({ queryKey: queryKeys.home.all })
      throw Object.assign(new Error('The task changed or is no longer editable. Reopen it to continue.'), {
        code: 'P0001',
      })
    }
  },
  onSuccess: (_data, value) => {
    for (const queryKey of [
      queryKeys.board.of(value.projectId),
      queryKeys.home.all,
      queryKeys.workload.all,
      queryKeys.timeline.all,
      queryKeys.weeklySummary.all,
      queryKeys.projects.all,
      ...(value.id ? [queryKeys.task.of(value.id)] : []),
    ])
      void client.invalidateQueries({ queryKey })
  },
})
async function submitPlan() {
  const value = plan.value
  const actor = userId.value
  if (!value || !editableIds.value.has(value.projectId) || !actor || savePlan.isPending.value) return
  const title = taskTitleSchema.safeParse(value.title)
  if (!value.id && !title.success) return void (planError.value = t('Enter a title.'))
  planError.value = ''
  try {
    await savePlan.mutateAsync({ ...value, actor, title: title.data ?? value.title })
    if (plan.value === value) plan.value = null
  } catch (cause) {
    if (plan.value === value) planError.value = toMessage(cause)
  }
}
const projects = computed(() =>
  (workspaceProjects.data.value ?? []).filter((item) => !item.archived_at).sort((a, b) => a.name.localeCompare(b.name)),
)
const groups = computed(() =>
  groupByDue(matching.value, new Date(`${today.value}T12:00:00`))
    .filter((group) => group.tasks.length)
    .map((group) => {
      const rows = new Map<string, { id: string; name: string; tasks: TaskSummary[] }>()
      for (const task of group.tasks) {
        const id = byProject.value ? task.project_id : 'all'
        const row = rows.get(id) ?? { id, name: task.project_name, tasks: [] }
        row.tasks.push(task)
        rows.set(row.id, row)
      }
      return { ...group, sections: [...rows.values()] }
    }),
)
const filtered = computed(
  () =>
    !!(
      search.value.trim() ||
      priority.value ||
      project.value ||
      type.value ||
      bucket.value ||
      from.value ||
      through.value
    ),
)
const closed = ref<DueState[]>([])
watch(bucket, (value) => {
  if (value) closed.value = closed.value.filter((item) => item !== value)
})
const toggle = (state: DueState) => {
  closed.value = closed.value.includes(state) ? closed.value.filter((s) => s !== state) : [...closed.value, state]
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('My Tasks') }}</h1>
      <template #actions>
        <UiButton v-if="editableProjects.length" size="sm" variant="primary" @click="startPlan()">
          <Plus /><span class="max-sm:sr-only">{{ t('New task') }}</span>
        </UiButton>
        <UiInput
          v-model="search"
          type="search"
          maxlength="120"
          class="h-7 w-36 text-xs sm:w-44"
          :placeholder="t('Filter by task title or key')"
          :aria-label="t('Filter by task title or key')"
      /></template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div class="mx-auto mb-4 flex max-w-5xl flex-wrap items-center gap-2">
        <UiSelect v-model="collection" :aria-label="t('Task collection')">
          <option value="assigned">{{ t('Assigned to me') }}</option>
          <option value="bookmarks">{{ t('Bookmarks') }}</option>
          <option value="recent">{{ t('Recently viewed') }}</option>
        </UiSelect>
        <UiSelect v-model="bucket" :aria-label="t('Task section')">
          <option value="">{{ t('All sections') }}</option>
          <option v-for="group in DUE_GROUPS" :key="group.state" :value="group.state">
            {{ t(group.label) }}
          </option>
        </UiSelect>
        <UiSelect v-model="project" class="w-44" :aria-label="t('Filter by project')">
          <option value="">{{ t('All projects') }}</option>
          <option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option>
        </UiSelect>
        <UiSelect v-model="priority" class="w-36" :aria-label="t('Filter by priority')">
          <option value="">{{ t('All priorities') }}</option>
          <option v-for="item in PRIORITIES" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
        </UiSelect>
        <UiSelect v-model="type" :aria-label="t('Filter by task type')">
          <option value="">{{ t('All task types') }}</option>
          <option v-for="item in TASK_TYPES" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
        </UiSelect>
        <UiSelect v-model="sort" class="w-36" :aria-label="t('Sort')">
          <option value="due">{{ t('Due date') }}</option>
          <option value="priority">{{ t('Priority') }}</option>
          <option value="title">{{ t('Title') }}</option>
          <option v-if="collection === 'recent'" value="recent">{{ t('Recently viewed') }}</option>
        </UiSelect>
        <UiButton size="sm" :aria-pressed="byProject" @click="byProject = !byProject">{{
          t('Group by project')
        }}</UiButton>
        <label class="flex items-center gap-1.5 text-xs text-muted">
          {{ t('Due from') }} <UiInput v-model="from" type="date" />
        </label>
        <label class="flex items-center gap-1.5 text-xs text-muted">
          {{ t('Due through') }} <UiInput v-model="through" type="date" />
        </label>
      </div>
      <p v-if="invalidRange" class="mx-auto max-w-5xl text-sm text-destructive" role="alert">
        {{ t('The end date must be on or after the start date.') }}
      </p>
      <ErrorState
        v-else-if="query.error.value && !query.data.value"
        :error="query.error.value"
        @retry="query.refetch()"
      />
      <div
        v-else-if="!query.data.value"
        class="mx-auto flex max-w-5xl flex-col gap-2"
        role="status"
        :aria-label="t('Loading')"
      >
        <UiSkeleton v-for="n in 6" :key="n" class="h-9" />
      </div>
      <div v-else-if="!groups.length" class="mx-auto max-w-5xl rounded-xl bg-surface shadow-card">
        <EmptyState
          :icon="SquareCheckBig"
          :title="
            filtered
              ? t('No matching tasks')
              : collection === 'bookmarks'
                ? t('No bookmarked tasks')
                : collection === 'recent'
                  ? t('No recently viewed tasks')
                  : t('No tasks assigned to you')
          "
          :description="
            filtered
              ? t('Try a different search or filter.')
              : collection === 'bookmarks'
                ? t('Bookmark a task from its details to find it here.')
                : collection === 'recent'
                  ? undefined
                  : t('When someone assigns you work in this workspace it appears here, grouped by deadline.')
          "
        />
      </div>
      <div v-else class="mx-auto flex max-w-5xl flex-col gap-4">
        <section v-for="group in groups" :key="group.state" :aria-label="group.label">
          <h2>
            <button
              type="button"
              class="mb-1 flex items-center gap-1.5 px-1 font-semibold"
              :class="group.state === 'overdue' && 'text-destructive'"
              :aria-expanded="!closed.includes(group.state)"
              @click="toggle(group.state)"
            >
              <ChevronDown
                class="size-3.5 transition-transform"
                :class="closed.includes(group.state) && '-rotate-90'"
              />{{ group.label
              }}<span class="font-normal text-subtle tabular-nums">{{
                query.data.value?.counts[group.state] ?? group.tasks.length
              }}</span>
            </button>
          </h2>
          <div v-if="!closed.includes(group.state)" class="space-y-2">
            <div v-for="section in group.sections" :key="section.id">
              <h3 v-if="byProject" class="px-1 py-1 text-xs text-muted">{{ section.name }}</h3>
              <ul class="overflow-hidden rounded-xl bg-surface shadow-card">
                <SummaryRow v-for="task in section.tasks" :key="task.id" :task="task">
                  <UiButton
                    v-if="editableIds.has(task.project_id)"
                    size="icon-sm"
                    variant="ghost"
                    class="mr-1"
                    :aria-label="t('Plan {name}', { name: task.title })"
                    @click="startPlan(task)"
                    ><Pencil
                  /></UiButton>
                </SummaryRow>
              </ul>
            </div>
          </div>
        </section>
      </div>
      <div v-if="!invalidRange && (page || hasMore)" class="mx-auto mt-4 flex max-w-5xl gap-2">
        <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
        <UiButton size="sm" :disabled="!hasMore" @click="page++">{{ t('Next page') }}</UiButton>
      </div>
    </div>
    <UiDialog v-if="plan" v-model:open="planOpen" :title="plan.id ? t('Plan task') : t('New task')">
      <form id="personal-task-plan" class="space-y-3" @submit.prevent="submitPlan">
        <UiField v-if="!plan.id" v-slot="{ id }" :label="t('Task title')">
          <UiInput :id="id" v-model="plan.title" required maxlength="200" />
        </UiField>
        <UiField v-if="!plan.id" v-slot="{ id }" :label="t('Project')">
          <UiSelect :id="id" v-model="plan.projectId">
            <option v-for="item in editableProjects" :key="item.id" :value="item.id">{{ item.name }}</option>
          </UiSelect>
        </UiField>
        <UiField v-slot="{ id }" :label="t('Due date')">
          <UiInput :id="id" v-model="plan.due" type="date" />
        </UiField>
        <UiField v-slot="{ id }" :label="t('Priority')">
          <UiSelect :id="id" v-model="plan.priority">
            <option v-for="item in PRIORITIES" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
          </UiSelect>
        </UiField>
        <p v-if="planError" class="text-xs text-destructive" role="alert">{{ planError }}</p>
      </form>
      <template #footer>
        <UiButton type="submit" variant="primary" form="personal-task-plan" :loading="savePlan.isPending.value">
          {{ plan.id ? t('Save') : t('Create task') }}
        </UiButton>
      </template>
    </UiDialog>
  </div>
</template>
