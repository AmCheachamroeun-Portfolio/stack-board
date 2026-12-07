<script setup lang="ts">
import { Plus, Target } from '@lucide/vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import type { ProjectGoal } from '#shared/types/models'
import type { Database } from '#shared/types/database.types'
import { formatDate } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectGoals } from '~/features/goals/queries'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

const { board, projectId } = useProjectContext()
const { dateStyle } = usePrefs()
const { confirm } = useConfirm()
const route = useRoute()
const db = useDb()
const client = useQueryClient()
const { announceChange } = useProjectChannel()
const statuses = { planned: 'Planned', active: 'Active', completed: 'Completed' } as const
const status = ref('')
const archived = ref(false)
const selected = computed(() => (typeof route.query.goal === 'string' ? route.query.goal : undefined))
const page = ref(0)
const size = 25
watch(
  [status, archived, selected],
  () => {
    page.value = 0
  },
  { flush: 'sync' },
)
const goals = useProjectGoals(
  projectId,
  computed(() => ({
    status: selected.value ? '' : status.value,
    archived: !selected.value && archived.value,
    goal: selected.value,
    offset: page.value * size,
    limit: size + 1,
  })),
)
const items = computed(() => goals.data.value?.slice(0, size) ?? [])
const milestones = computed(() => board.value.milestones?.filter((item) => !item.archived_at) ?? [])
const people = computed(() => new Map(board.value.members.map((person) => [person.user_id, person.full_name])))
type Draft = {
  id: string | null
  version: number | null
  title: string
  description: string
  owner: string
  start: string
  target: string
  status: ProjectGoal['status']
  mode: ProjectGoal['progress_mode']
  manual: number | string
  tasks: string[]
  milestones: string[]
}
const draft = ref<Draft | null>(null)
const findTask = ref('')
const taskId = ref('')
const milestoneId = ref('')
const error = ref('')
const available = computed(() => {
  const term = findTask.value.trim().toLowerCase()
  if (!term || !draft.value) return []
  return board.value.tasks
    .filter(
      (task) =>
        !draft.value!.tasks.includes(task.id) &&
        `${taskKey(board.value.project.key, task.number)} ${task.title}`.toLowerCase().includes(term),
    )
    .slice(0, 25)
})
const taskMap = computed(() => new Map(board.value.tasks.map((item) => [item.id, item])))
const milestoneMap = computed(() => new Map(milestones.value.map((item) => [item.id, item.name])))
watch(findTask, () => {
  taskId.value = ''
})
function edit(goal?: ProjectGoal) {
  if (!board.value.can_edit) return
  findTask.value = ''
  taskId.value = ''
  milestoneId.value = ''
  error.value = ''
  draft.value = {
    id: goal?.id ?? null,
    version: goal?.version ?? null,
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    owner: goal?.owner_id ?? '',
    start: goal?.start_date ?? '',
    target: goal?.target_date ?? '',
    status: goal?.status ?? 'planned',
    mode: goal?.progress_mode ?? 'manual',
    manual: goal?.manual_progress ?? 0,
    tasks: goal?.tasks.map((item) => item.id) ?? [],
    milestones: goal?.milestones.map((item) => item.id) ?? [],
  }
}
function refresh(project: string) {
  announceChange(project, 'goals')
  return Promise.all([
    client.invalidateQueries({ queryKey: queryKeys.projectGoals.of(project) }),
    client.invalidateQueries({ queryKey: queryKeys.search.all }),
  ])
}
const save = useMutation({
  meta: { silent: true },
  mutationFn: (value: Database['public']['Functions']['save_project_goal']['Args']) =>
    unwrap(db.rpc('save_project_goal', value)),
  onSuccess: (_id, value) => {
    draft.value = null
    return refresh(value.p_project)
  },
})
const archive = useMutation({
  mutationFn: (value: { goal: ProjectGoal; project: string }) =>
    check(
      db.rpc('set_project_goal_archived', {
        p_goal: value.goal.id,
        p_version: value.goal.version,
        p_archived: !value.goal.archived_at,
      }),
    ),
  onSuccess: (_data, value) => refresh(value.project),
})
async function submit() {
  const current = draft.value
  if (!current || save.isPending.value || !board.value.can_edit) return
  error.value = ''
  if (!current.title.trim() || (current.start && current.target && current.start > current.target)) {
    error.value = t('Enter valid goal details.')
    return
  }
  try {
    await save.mutateAsync({
      p_project: projectId.value,
      p_id: current.id,
      p_version: current.version,
      p_title: current.title,
      p_description: current.description,
      p_owner: current.owner || null,
      p_start: current.start || null,
      p_target: current.target || null,
      p_status: current.status,
      p_mode: current.mode,
      p_progress: Number(current.manual),
      p_tasks: current.tasks,
      p_milestones: current.milestones,
    })
  } catch (cause) {
    error.value = toMessage(cause)
  }
}
async function setArchive(goal: ProjectGoal) {
  if (
    !goal.archived_at &&
    !(await confirm({
      title: t('Archive this goal?'),
      description: t('You can restore it from archived goals.'),
      confirmLabel: t('Archive'),
    }))
  )
    return
  if (board.value.can_edit && !archive.isPending.value) archive.mutate({ goal, project: projectId.value })
}
function addTask() {
  const current = draft.value
  if (current && current.tasks.length < 100 && available.value.some((task) => task.id === taskId.value)) {
    current.tasks.push(taskId.value)
    taskId.value = ''
  }
}
function addMilestone() {
  const current = draft.value
  if (
    current &&
    current.milestones.length < 30 &&
    milestoneMap.value.has(milestoneId.value) &&
    !current.milestones.includes(milestoneId.value)
  ) {
    current.milestones.push(milestoneId.value)
    milestoneId.value = ''
  }
}
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-5">
    <section class="mx-auto max-w-5xl space-y-3">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <h1 class="font-semibold">{{ t('Project goals') }}</h1>
        <UiButton v-if="board.can_edit && !goals.error.value" variant="primary" size="sm" @click="edit()">
          <Plus />{{ t('New goal') }}
        </UiButton>
      </header>
      <UiButton v-if="selected" as-child size="sm" variant="ghost">
        <NuxtLink :to="{ query: { ...route.query, goal: undefined } }">{{ t('View all goals') }}</NuxtLink>
      </UiButton>
      <div v-else class="flex flex-wrap gap-2">
        <UiSelect v-model="status" :aria-label="t('Goal status')">
          <option value="">{{ t('All statuses') }}</option>
          <option v-for="(label, value) in statuses" :key="value" :value="value">{{ t(label) }}</option>
        </UiSelect>
        <UiButton size="sm" :aria-pressed="archived" @click="archived = !archived">{{ t('Archived goals') }}</UiButton>
      </div>
      <ErrorState v-if="goals.error.value" :error="goals.error.value" @retry="goals.refetch()" />
      <UiSkeleton v-else-if="goals.isPending.value" class="h-24" />
      <EmptyState v-else-if="!items.length" :icon="Target" :title="t('No matching goals')" />
      <ul v-else class="grid gap-3 lg:grid-cols-2">
        <li v-for="goal in items" :key="goal.id" class="min-w-0 space-y-2 rounded-xl bg-surface p-3 shadow-card">
          <div class="flex flex-wrap items-start justify-between gap-2">
            <h2 class="min-w-0 break-words font-semibold">{{ goal.title }}</h2>
            <span class="text-xs text-muted">{{ t(statuses[goal.status]) }}</span>
          </div>
          <p v-if="goal.description" class="whitespace-pre-wrap break-words text-sm text-muted">
            {{ goal.description }}
          </p>
          <p
            v-if="goal.owner_id || goal.start_date || goal.target_date"
            class="flex flex-wrap gap-2 text-xs text-subtle"
          >
            <span v-if="goal.owner_id">{{ people.get(goal.owner_id) || t('Owner unavailable') }}</span>
            <span v-if="goal.start_date">{{
              t('Starts {date}', { date: formatDate(goal.start_date, dateStyle) })
            }}</span>
            <span v-if="goal.target_date">{{
              t('Due {date}', { date: formatDate(goal.target_date, dateStyle) })
            }}</span>
          </p>
          <p v-if="goal.progress !== null" class="text-xs text-muted">
            {{ t('{count}% complete', { count: goal.progress }) }}
          </p>
          <ProgressBar
            v-if="goal.progress !== null"
            :value="goal.progress"
            :label="t('{name} progress', { name: goal.title })"
          />
          <p v-else class="text-xs text-muted">{{ t('No linked tasks') }}</p>
          <details v-if="goal.tasks.length || goal.milestones.length" class="text-xs">
            <summary class="cursor-pointer">{{ t('Linked work') }}</summary>
            <ul class="space-y-1 px-2 pt-1">
              <li v-for="task in goal.tasks" :key="task.id">
                <NuxtLink
                  class="break-words text-primary hover:underline"
                  :to="{ query: { ...route.query, task: task.id } }"
                >
                  {{ taskKey(board.project.key, task.number) }} {{ task.title }}
                </NuxtLink>
              </li>
              <li v-for="milestone in goal.milestones" :key="milestone.id">
                <NuxtLink
                  :to="{ path: `/p/${projectId}/milestones`, query: { m: milestone.id } }"
                  class="break-words text-primary hover:underline"
                  >{{ milestone.name }}</NuxtLink
                >
              </li>
            </ul>
          </details>
          <div v-if="board.can_edit" class="flex gap-1">
            <UiButton v-if="!goal.archived_at" size="sm" variant="ghost" @click="edit(goal)">{{ t('Edit') }}</UiButton>
            <UiButton size="sm" variant="ghost" :disabled="archive.isPending.value" @click="setArchive(goal)">
              {{ goal.archived_at ? t('Restore') : t('Archive') }}
            </UiButton>
          </div>
        </li>
      </ul>
      <div v-if="page || (goals.data.value?.length ?? 0) > size" class="flex gap-2">
        <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
        <UiButton size="sm" :disabled="(goals.data.value?.length ?? 0) <= size" @click="page++">{{
          t('Next page')
        }}</UiButton>
      </div>
    </section>
    <UiDialog
      v-if="draft"
      :open="true"
      :title="draft.id ? t('Edit goal') : t('New goal')"
      wide
      @update:open="
        (value) => {
          if (!value && !save.isPending.value) draft = null
        }
      "
    >
      <form id="project-goal-form" class="space-y-3" @submit.prevent="submit">
        <UiField v-slot="{ id }" :label="t('Title')"
          ><UiInput :id="id" v-model="draft.title" required maxlength="160"
        /></UiField>
        <UiField v-slot="{ id }" :label="t('Description')"
          ><UiTextarea :id="id" v-model="draft.description" maxlength="3000"
        /></UiField>
        <div class="grid gap-2 sm:grid-cols-2">
          <UiField v-slot="{ id }" :label="t('Owner')">
            <UiSelect :id="id" v-model="draft.owner" class="w-full">
              <option value="">{{ t('None') }}</option>
              <option v-for="[user, name] in people" :key="user" :value="user">{{ name }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Goal status')">
            <UiSelect :id="id" v-model="draft.status" class="w-full">
              <option v-for="(label, value) in statuses" :key="value" :value="value">{{ t(label) }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Start date')"
            ><UiInput :id="id" v-model="draft.start" type="date"
          /></UiField>
          <UiField v-slot="{ id }" :label="t('Target date')"
            ><UiInput :id="id" v-model="draft.target" type="date"
          /></UiField>
          <UiField v-slot="{ id }" :label="t('Progress method')">
            <UiSelect :id="id" v-model="draft.mode" class="w-full">
              <option value="manual">{{ t('Manual') }}</option>
              <option value="tasks">{{ t('Linked tasks') }}</option>
            </UiSelect>
          </UiField>
          <UiField v-if="draft.mode === 'manual'" v-slot="{ id }" :label="t('Progress (%)')">
            <UiInput :id="id" v-model="draft.manual" type="number" min="0" max="100" required />
          </UiField>
        </div>
        <UiField v-slot="{ id }" :label="t('Link a task')">
          <UiInput :id="id" v-model="findTask" type="search" :placeholder="t('Find a task by title or key')" />
        </UiField>
        <div v-if="available.length" class="flex flex-wrap gap-2">
          <UiSelect v-model="taskId" class="min-w-32 flex-1" :aria-label="t('Choose a task')">
            <option value="">{{ t('Choose a task') }}</option>
            <option v-for="item in available" :key="item.id" :value="item.id">{{ item.title }}</option>
          </UiSelect>
          <UiButton size="sm" :disabled="!taskId || draft.tasks.length >= 100" @click="addTask">{{
            t('Link task')
          }}</UiButton>
        </div>
        <ul v-if="draft.tasks.length" class="flex flex-wrap gap-1">
          <li v-for="item in draft.tasks" :key="item">
            <UiButton
              size="sm"
              variant="ghost"
              :aria-label="t('Remove {name}', { name: taskMap.get(item)?.title ?? item })"
              @click="draft.tasks = draft.tasks.filter((entry) => entry !== item)"
              >{{ taskMap.get(item)?.title ?? item }} ×</UiButton
            >
          </li>
        </ul>
        <div v-if="milestones.length" class="flex flex-wrap gap-2">
          <UiSelect v-model="milestoneId" class="min-w-32 flex-1" :aria-label="t('Link a milestone')">
            <option value="">{{ t('Link a milestone') }}</option>
            <option
              v-for="item in milestones"
              :key="item.id"
              :value="item.id"
              :disabled="draft.milestones.includes(item.id)"
            >
              {{ item.name }}
            </option>
          </UiSelect>
          <UiButton size="sm" :disabled="!milestoneId || draft.milestones.length >= 30" @click="addMilestone">{{
            t('Link milestone')
          }}</UiButton>
        </div>
        <ul v-if="draft.milestones.length" class="flex flex-wrap gap-1">
          <li v-for="item in draft.milestones" :key="item">
            <UiButton
              size="sm"
              variant="ghost"
              :aria-label="t('Remove {name}', { name: milestoneMap.get(item) ?? item })"
              @click="draft.milestones = draft.milestones.filter((entry) => entry !== item)"
              >{{ milestoneMap.get(item) ?? item }} ×</UiButton
            >
          </li>
        </ul>
        <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
      </form>
      <template #footer>
        <UiButton variant="ghost" :disabled="save.isPending.value" @click="draft = null">{{ t('Cancel') }}</UiButton>
        <UiButton type="submit" form="project-goal-form" variant="primary" :loading="save.isPending.value">{{
          t('Save')
        }}</UiButton>
      </template>
    </UiDialog>
  </div>
</template>
