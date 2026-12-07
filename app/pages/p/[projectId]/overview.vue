<script setup lang="ts">
import { t, msg, tp } from '#shared/utils/i18n'
import { Github } from '~/utils/brandIcons'
import { CATEGORY_LABELS, PROJECT_HEALTH, ROLE_LABELS, type ProjectHealth } from '#shared/constants'
import { formatDate, formatDateTime, toDateKey } from '#shared/utils/dates'
import {
  milestoneProgress,
  milestoneState,
  MILESTONE_STATES,
  NO_TASKS,
  progressText,
  sortMilestones,
} from '#shared/utils/milestones'
import { projectTotals, sprintProgress, UPCOMING_DAYS } from '#shared/utils/overview'
import { formatDuration } from '#shared/utils/time'
import { useProjectContext } from '~/features/projects/context'
import { useProjectActivity, useRunningTimers } from '~/features/projects/overview'
import { useProjectTime } from '~/features/time/queries'

const MILESTONES_SHOWN = 4
const { projectId, board } = useProjectContext()
const { dateStyle, timeFormat } = usePrefs()
const project = computed(() => board.value.project)
const totals = computed(() => projectTotals(board.value.tasks))
const person = (id: string | null | undefined) => board.value.members.find((m) => m.user_id === id)

// Health: recorded by a person. Absent from the board until the database has the migration.
const healthAvailable = computed(() => 'health' in project.value)
const health = computed(() => PROJECT_HEALTH.find((h) => h.value === project.value.health))
const TONE: Record<ProjectHealth, string> = {
  on_track: 'bg-primary-soft text-primary',
  at_risk: 'bg-active text-warning',
  off_track: 'bg-active text-destructive',
  on_hold: 'bg-active text-muted',
  completed: 'bg-primary-soft text-primary',
}
const canSetHealth = computed(() => board.value.can_manage && !project.value.archived_at)
const editingHealth = ref(false)

const figures = computed(() => [
  { label: t('Not completed'), value: totals.value.active },
  { label: t('Overdue'), value: totals.value.overdue },
  { label: t('Due within {count} days', { count: UPCOMING_DAYS }), value: totals.value.upcoming },
  { label: t('Completed'), value: totals.value.completed },
])

const milestones = computed(() => {
  const progress = milestoneProgress(board.value.tasks)
  return sortMilestones((board.value.milestones ?? []).filter((m) => !m.archived_at && !m.completed_at)).map((m) => ({
    milestone: m,
    state: milestoneState(m),
    progress: progress.get(m.id) ?? NO_TASKS,
  }))
})
const completedMilestones = computed(
  () => (board.value.milestones ?? []).filter((m) => !m.archived_at && m.completed_at).length,
)

const sprint = computed(() => board.value.sprints.find((s) => s.status === 'active'))
const sprintFigures = computed(() => (sprint.value ? sprintProgress(board.value.tasks, sprint.value) : null))
const sprintLate = computed(() => !!sprint.value?.end_date && sprint.value.end_date < toDateKey(new Date()))

const time = useProjectTime(
  projectId,
  computed(() => null),
)
const timeMissing = computed(() => (time.error.value as { code?: string } | null)?.code === 'PGRST202')

const running = useRunningTimers(projectId)
const timers = computed(() =>
  (running.data.value ?? []).map((timer) => ({
    id: timer.id,
    who: person(timer.user_id)?.full_name ?? t('Someone'),
    task: board.value.tasks.find((x) => x.id === timer.task_id),
    started: timer.started_at,
  })),
)
/** Time against the tasks that carry an estimate, so the two figures describe the same work. */
const compared = computed(() => {
  const data = time.data.value
  if (!data || !Number(data.estimated_hours)) return null
  const spent = data.spent_on_estimated
  const planned = Number(data.estimated_hours) * 3600
  return { spent, planned, percent: Math.round((spent / planned) * 100) }
})

const activity = useProjectActivity(projectId)

const statuses = computed(() =>
  board.value.columns.map((c) => ({
    id: c.id,
    name: c.name,
    category: t(CATEGORY_LABELS[c.category]),
    count: board.value.tasks.filter((task) => task.column_id === c.id && !task.archived_at).length,
  })),
)

const card = 'rounded-xl bg-surface p-3 shadow-card sm:p-4'
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <div class="mx-auto grid max-w-5xl items-start gap-3 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div class="flex min-w-0 flex-col gap-3">
        <section :class="card" aria-labelledby="health-heading">
          <header class="flex flex-wrap items-center gap-2">
            <h2 id="health-heading" class="font-semibold">{{ t('Status') }}</h2>
            <span class="text-xs text-subtle">{{ t('Set by a person') }}</span>
            <UiButton v-if="healthAvailable && canSetHealth" size="sm" class="ml-auto" @click="editingHealth = true">{{
              health ? t('Update status') : t('Set status')
            }}</UiButton>
          </header>
          <p v-if="!healthAvailable" class="mt-2 text-xs text-muted">
            {{ t('This database needs the project status update before a status can be recorded.') }}
          </p>
          <template v-else-if="health">
            <p class="mt-2">
              <span class="rounded-md px-2 py-0.5 text-xs font-semibold" :class="TONE[health.value]" data-health>{{
                t(health.label)
              }}</span>
            </p>
            <p v-if="project.health_note" class="mt-2 text-[0.8125rem] whitespace-pre-line wrap-anywhere">
              {{ project.health_note }}
            </p>
            <p v-if="project.health_updated_at" class="mt-2 text-xs text-subtle">
              {{
                t('Updated {date} by {name}', {
                  date: formatDateTime(project.health_updated_at, dateStyle, timeFormat),
                  name: person(project.health_updated_by)?.full_name ?? t('a former member'),
                })
              }}
            </p>
          </template>
          <p v-else class="mt-2 text-xs text-muted">
            {{ t('No status has been set.') }}
            <template v-if="!canSetHealth">{{ t('A project manager can set one.') }}</template>
          </p>
        </section>

        <section :class="card" aria-labelledby="progress-heading">
          <header class="flex flex-wrap items-center gap-2">
            <h2 id="progress-heading" class="font-semibold">{{ t('Progress') }}</h2>
            <span class="text-xs text-subtle">{{ t('Counted from tasks, including subtasks') }}</span>
            <NuxtLink :to="`/p/${projectId}/analytics`" class="ml-auto text-xs text-primary hover:underline">{{
              t('Analytics')
            }}</NuxtLink>
          </header>
          <p v-if="totals.percent === null" class="mt-2 text-xs text-muted">
            {{ t('This project has no tasks yet.') }}
          </p>
          <template v-else>
            <p class="mt-2 text-xs text-muted">
              <span class="text-xl font-semibold tracking-tight text-foreground tabular-nums"
                >{{ totals.percent }}%</span
              >
              {{
                tp(totals.total, '{done} of {count} task completed', '{done} of {count} tasks completed', {
                  done: totals.completed,
                })
              }}
            </p>
            <ProgressBar class="mt-2" :value="totals.percent" :label="t('Project progress')" />
            <dl class="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div v-for="f in figures" :key="f.label" class="rounded-lg bg-active px-2.5 py-2">
                <dt class="text-[0.6875rem] text-muted">{{ f.label }}</dt>
                <dd class="text-base font-semibold tabular-nums">{{ f.value }}</dd>
              </div>
            </dl>
            <ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted" :aria-label="t('Tasks by column')">
              <li v-for="s in statuses" :key="s.id" :title="s.category">
                {{ s.name }} <span class="font-medium text-foreground tabular-nums">{{ s.count }}</span>
              </li>
            </ul>
          </template>
        </section>

        <OverviewAttention />

        <ProjectGoalSummary :class="card" />
        <section v-if="board.milestones" :class="card" aria-labelledby="overview-milestones-heading">
          <header class="flex flex-wrap items-center gap-2">
            <h2 id="overview-milestones-heading" class="font-semibold">{{ t('Milestones') }}</h2>
            <span v-if="board.milestones.length" class="text-xs text-subtle tabular-nums">{{
              t('{open} open · {completed} completed', { open: milestones.length, completed: completedMilestones })
            }}</span>
            <NuxtLink :to="`/p/${projectId}/milestones`" class="ml-auto text-xs text-primary hover:underline">{{
              t('All milestones')
            }}</NuxtLink>
          </header>
          <p v-if="!milestones.length" class="mt-2 text-xs text-muted">{{ t('No open milestones.') }}</p>
          <ul v-else class="mt-2 flex flex-col gap-3">
            <li v-for="row in milestones.slice(0, MILESTONES_SHOWN)" :key="row.milestone.id">
              <div class="flex flex-wrap items-baseline gap-x-2">
                <NuxtLink
                  :to="{ path: `/p/${projectId}/milestones`, query: { m: row.milestone.id } }"
                  class="min-w-0 font-medium wrap-anywhere hover:underline"
                  >{{ row.milestone.name }}</NuxtLink
                >
                <span class="text-xs" :class="row.state === 'late' ? 'text-destructive' : 'text-subtle'">{{
                  row.milestone.target_date
                    ? `${row.state === 'late' ? `${t(MILESTONE_STATES.late)}: ` : ''}${formatDate(row.milestone.target_date, dateStyle)}`
                    : t(MILESTONE_STATES.undated)
                }}</span>
              </div>
              <ProgressBar
                v-if="row.progress.percent !== null"
                class="mt-1"
                :value="row.progress.percent"
                :label="t('{name} progress', { name: row.milestone.name })"
              />
              <p class="mt-1 text-xs text-muted">{{ progressText(row.progress) }}</p>
            </li>
          </ul>
          <p v-if="milestones.length > MILESTONES_SHOWN" class="mt-2 text-xs text-subtle">
            {{ t('{count} more on the milestones page.', { count: milestones.length - MILESTONES_SHOWN }) }}
          </p>
        </section>

        <section v-if="project.sprints_enabled" :class="card" aria-labelledby="overview-sprint-heading">
          <header class="flex flex-wrap items-center gap-2">
            <h2 id="overview-sprint-heading" class="font-semibold">{{ t('Active sprint') }}</h2>
            <NuxtLink :to="`/p/${projectId}/backlog`" class="ml-auto text-xs text-primary hover:underline">{{
              t('Backlog')
            }}</NuxtLink>
          </header>
          <p v-if="!sprint || !sprintFigures" class="mt-2 text-xs text-muted">{{ t('No sprint is running.') }}</p>
          <template v-else>
            <div class="mt-2 flex flex-wrap items-baseline gap-x-2">
              <span class="font-medium wrap-anywhere">{{ sprint.name }}</span>
              <span v-if="sprint.end_date" class="text-xs" :class="sprintLate ? 'text-destructive' : 'text-subtle'">{{
                sprintLate
                  ? t('Was due to end {date}', { date: formatDate(sprint.end_date, dateStyle) })
                  : t('Ends {date}', { date: formatDate(sprint.end_date, dateStyle) })
              }}</span>
            </div>
            <ProgressBar
              v-if="sprintFigures.percent !== null"
              class="mt-1"
              :value="sprintFigures.percent"
              :label="t('{name} progress', { name: sprint.name })"
            />
            <p class="mt-1 text-xs text-muted">
              {{
                sprintFigures.total
                  ? tp(sprintFigures.total, '{done} of {count} task done', '{done} of {count} tasks done', {
                      done: sprintFigures.completed,
                    })
                  : t('No tasks in this sprint yet')
              }}
            </p>
          </template>
        </section>

        <section :class="card" aria-labelledby="effort-heading">
          <header class="flex flex-wrap items-center gap-2">
            <h2 id="effort-heading" class="font-semibold">{{ t('Hours') }}</h2>
            <NuxtLink :to="`/p/${projectId}/analytics`" class="ml-auto text-xs text-primary hover:underline">{{
              t('Time by person and task')
            }}</NuxtLink>
          </header>
          <dl class="mt-2 grid gap-2 sm:grid-cols-2">
            <div class="rounded-lg bg-active px-2.5 py-2">
              <dt class="text-[0.6875rem] text-muted">{{ t('Estimated') }}</dt>
              <dd class="text-base font-semibold tabular-nums">
                {{ totals.estimated ? t('{count}h', { count: totals.estimatedHours }) : t('No estimates') }}
              </dd>
              <dd class="text-[0.6875rem] text-subtle">
                <template v-if="totals.estimated"
                  >{{ tp(totals.estimated, 'From {count} task.', 'From {count} tasks.') }}
                </template>
                <template v-if="totals.openWithoutEstimate">{{
                  tp(totals.openWithoutEstimate, '{count} open task has none.', '{count} open tasks have none.')
                }}</template>
              </dd>
            </div>
            <div class="rounded-lg bg-active px-2.5 py-2">
              <dt class="text-[0.6875rem] text-muted">{{ t('Tracked') }}</dt>
              <dd class="text-base font-semibold tabular-nums">
                <template v-if="time.data.value">{{ formatDuration(time.data.value.total_seconds) }}</template>
                <template v-else-if="timeMissing">{{ t('Not available') }}</template>
                <button v-else-if="time.error.value" type="button" class="underline" @click="time.refetch()">
                  {{ t('Retry') }}
                </button>
                <UiSkeleton v-else class="h-6 w-16" />
              </dd>
              <dd class="text-[0.6875rem] text-subtle">
                {{
                  timeMissing
                    ? t('This database needs the time tracking update.')
                    : t('All finished time entries. Running timers are not included.')
                }}
              </dd>
            </div>
          </dl>
          <p v-if="compared" class="mt-2 text-xs text-muted tabular-nums" data-compared>
            <TransText
              :source="
                msg('On the tasks that have an estimate, {spent} has been logged of {planned} estimated ({percent}%).')
              "
            >
              <template #spent>
                <span class="font-medium text-foreground">{{ formatDuration(compared.spent) }}</span>
              </template>
              <template #planned>
                <span class="font-medium text-foreground">{{ formatDuration(compared.planned) }}</span>
              </template>
              <template #percent>{{ compared.percent }}</template>
            </TransText>
          </p>
          <template v-if="timers.length">
            <h3 class="mt-3 text-xs font-medium text-muted">{{ t('Running now, not yet counted') }}</h3>
            <ul class="mt-1 flex flex-col gap-1" :aria-label="t('Running timers')">
              <li v-for="item in timers" :key="item.id" class="text-xs text-muted wrap-anywhere">
                <span class="font-medium text-foreground">{{ item.who }}</span>
                <template v-if="item.task"> {{ t('on {title}', { title: item.task.title }) }}</template>
                <span class="text-subtle">
                  {{ t('since {date}', { date: formatDateTime(item.started, dateStyle, timeFormat) }) }}</span
                >
              </li>
            </ul>
          </template>
        </section>
      </div>

      <div class="flex min-w-0 flex-col gap-3">
        <section :class="card" aria-labelledby="details-heading">
          <header class="flex items-center gap-2">
            <h2 id="details-heading" class="font-semibold">{{ t('Details') }}</h2>
            <NuxtLink
              v-if="board.can_manage"
              :to="`/p/${projectId}/settings`"
              class="ml-auto text-xs text-primary hover:underline"
              >{{ t('Settings') }}</NuxtLink
            >
          </header>
          <p v-if="project.description" class="mt-2 text-xs whitespace-pre-line text-muted wrap-anywhere">
            {{ project.description }}
          </p>
          <p v-else class="mt-2 text-xs text-subtle">{{ t('No description.') }}</p>
          <dl class="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-xs">
            <dt class="text-subtle">{{ t('Owner') }}</dt>
            <dd class="flex items-center gap-1.5 wrap-anywhere">
              <template v-if="person(project.owner_id)"
                ><UserAvatar
                  :name="person(project.owner_id)!.full_name"
                  :path="person(project.owner_id)!.avatar_path"
                  :size="16"
                />{{ person(project.owner_id)!.full_name }}</template
              >
              <template v-else>{{ t('Nobody') }}</template>
            </dd>
            <dt class="text-subtle">{{ t('State') }}</dt>
            <dd>{{ project.archived_at ? t('Archived, read only') : t('Active') }}</dd>
            <dt class="text-subtle">{{ t('Starts') }}</dt>
            <dd class="tabular-nums">
              {{ project.start_date ? formatDate(project.start_date, dateStyle) : t('Not set') }}
            </dd>
            <dt class="text-subtle">{{ t('Target completion') }}</dt>
            <dd class="tabular-nums">
              {{ project.due_date ? formatDate(project.due_date, dateStyle) : t('Not set') }}
            </dd>
            <dt class="text-subtle">{{ t('Access') }}</dt>
            <dd>{{ project.visibility === 'restricted' ? t('Restricted') : t('Everyone in the workspace') }}</dd>
          </dl>
          <template v-if="board.repositories?.length">
            <h3 class="mt-3 text-xs font-medium text-muted">{{ t('GitHub repositories') }}</h3>
            <ul class="mt-1 flex flex-col gap-1">
              <li v-for="r in board.repositories" :key="r.id">
                <a
                  :href="r.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="flex items-center gap-1.5 text-xs hover:underline"
                  ><Github class="size-3.5 shrink-0" aria-hidden="true" /><span class="truncate"
                    >{{ r.repo_owner }}/{{ r.repo_name }}</span
                  ></a
                >
              </li>
            </ul>
          </template>
        </section>

        <OverviewWorkload />

        <OverviewLinks />

        <section :class="card" aria-labelledby="members-heading">
          <h2 id="members-heading" class="font-semibold">
            {{ t('Members') }}
            <span class="text-xs font-normal text-subtle tabular-nums">{{ board.members.length }}</span>
          </h2>
          <ul class="mt-2 flex max-h-56 flex-col gap-1.5 overflow-y-auto">
            <li v-for="m in board.members" :key="m.user_id" class="flex items-center gap-2 text-xs">
              <UserAvatar :name="m.full_name" :path="m.avatar_path" :size="20" />
              <span class="min-w-0 flex-1 truncate">{{ m.full_name }}</span>
              <span class="text-subtle">{{ t(ROLE_LABELS[m.role]) }}</span>
            </li>
          </ul>
        </section>

        <section :class="card" aria-labelledby="overview-activity-heading">
          <h2 id="overview-activity-heading" class="font-semibold">{{ t('Recent activity') }}</h2>
          <p v-if="activity.error.value && !activity.data.value" class="mt-2 text-xs text-destructive" role="alert">
            {{ t('Activity could not be loaded.') }}
            <button type="button" class="underline" @click="activity.refetch()">{{ t('Retry') }}</button>
          </p>
          <UiSkeleton v-else-if="!activity.data.value" class="mt-2 h-24" />
          <p v-else-if="!activity.data.value.length" class="mt-2 text-xs text-subtle">
            {{ t('Nothing has happened yet.') }}
          </p>
          <ol v-else class="mt-2 flex flex-col gap-2">
            <li v-for="entry in activity.data.value" :key="entry.id" class="text-xs text-muted wrap-anywhere">
              <strong class="font-medium text-foreground">{{
                person(entry.actor_id)?.full_name ?? t('Someone')
              }}</strong>{{ ' ' }}
              <NuxtLink
                v-if="entry.task_id"
                :to="{ query: { task: entry.task_id } }"
                class="hover:text-foreground hover:underline"
                >{{ activityText(entry.action, entry.meta) }}</NuxtLink
              >
              <template v-else>{{ activityText(entry.action, entry.meta) }}</template>
              <span class="block text-[0.6875rem] text-subtle">{{
                formatDateTime(entry.created_at, dateStyle, timeFormat)
              }}</span>
            </li>
          </ol>
        </section>
      </div>
    </div>
    <LazyHealthDialog v-if="editingHealth" @close="editingHealth = false" />
  </div>
</template>
