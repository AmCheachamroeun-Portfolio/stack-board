<script setup lang="ts">
import { FolderPlus, SquareCheckBig } from '@lucide/vue'
import { format, formatDistanceToNowStrict, parseISO } from 'date-fns'
import { dueState } from '#shared/utils/dates'
import { canCreateProjects } from '#shared/utils/permissions'
import { percent } from '#shared/utils/tasks'
import { useHome } from '~/features/home/queries'
import { useProjects } from '~/features/projects/queries'
import { useWorkspace } from '~/features/workspaces/queries'

useHead({ title: 'Home' })
const ui = useUiStore()
const { role, workspace } = useWorkspace()
const home = useHome()
// The sidebar already reads the project list; statuses come from it rather than a second read.
const projects = useProjects()
const health = (id: string) => projects.data.value?.find((p) => p.id === id)?.health
const data = computed(() => home.data.value)
const tasks = computed(() => data.value?.tasks ?? [])
const overdue = computed(() => tasks.value.filter((t) => dueState(t) === 'overdue'))
const upcoming = computed(() => tasks.value.filter((t) => ['today', 'upcoming'].includes(dueState(t))))
const open = computed(() => tasks.value.filter((t) => !t.completed_at))
const done = computed(() => tasks.value.length - open.value.length)
const focus = computed(() =>
  [...overdue.value, ...upcoming.value, ...open.value.filter((t) => !t.due_date)].slice(0, 12),
)
const today = format(new Date(), 'EEEE, d MMMM')
const card = 'overflow-hidden rounded-xl bg-surface shadow-card'
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader
      ><h1 class="font-semibold">Home</h1>
      <span class="text-xs text-subtle">{{ today }}</span></PageHeader
    >
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <ErrorState v-if="home.error.value && !data" :error="home.error.value" @retry="home.refetch()" />
      <div
        v-else-if="!data"
        class="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1fr_20rem]"
        role="status"
        aria-label="Loading"
      >
        <UiSkeleton class="h-80" /><UiSkeleton class="h-80" />
      </div>
      <div v-else class="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div class="flex min-w-0 flex-col gap-4">
          <section :class="card" aria-labelledby="focus-heading">
            <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
              <h2 id="focus-heading" class="font-semibold">Assigned to you</h2>
              <p class="text-xs text-muted">
                {{ open.length }} open<span v-if="overdue.length" class="font-medium text-destructive">
                  · {{ overdue.length }} overdue</span
                ><span v-if="upcoming.length"> · {{ upcoming.length }} with upcoming deadlines</span>
              </p>
              <NuxtLink to="/my-tasks" class="ml-auto text-xs font-medium text-primary hover:underline"
                >All my tasks</NuxtLink
              >
            </header>
            <ul v-if="focus.length">
              <SummaryRow v-for="task in focus" :key="task.id" :task="task" />
            </ul>
            <EmptyState
              v-else
              :icon="SquareCheckBig"
              title="Nothing waiting on you"
              description="Tasks assigned to you show up here."
            />
            <footer v-if="tasks.length" class="flex items-center gap-3 border-t px-3 py-2 text-xs text-muted">
              <span>{{ done }} of {{ tasks.length }} completed</span
              ><ProgressBar
                class="flex-1"
                :value="percent(done, tasks.length)"
                label="Your completion progress, including work finished in the last 30 days"
              /><span class="text-subtle">last 30 days</span>
            </footer>
          </section>
          <section aria-labelledby="recent-heading">
            <h2 id="recent-heading" class="mb-1.5 px-1 font-semibold">Recent projects</h2>
            <ul v-if="data.recent_projects.length" class="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              <li v-for="project in data.recent_projects" :key="project.id">
                <NuxtLink
                  :to="`/p/${project.id}`"
                  class="flex items-center gap-2.5 rounded-lg bg-surface px-3 py-2.5 shadow-card transition-shadow hover:shadow-raised"
                >
                  <EntityIcon :icon="project.icon" :color="project.color" :size="28" />
                  <span class="min-w-0"
                    ><span class="flex items-center gap-1.5"
                      ><span class="truncate font-medium">{{ project.name }}</span
                      ><HealthBadge :health="health(project.id)" /></span
                    ><span class="block text-[0.6875rem] text-subtle"
                      >Opened {{ formatDistanceToNowStrict(parseISO(project.visited_at)) }} ago</span
                    ></span
                  >
                </NuxtLink>
              </li>
            </ul>
            <div v-else :class="card">
              <EmptyState
                :icon="FolderPlus"
                title="No recent projects"
                :description="`Open or create a project in ${workspace?.name ?? 'this workspace'}.`"
              >
                <UiButton v-if="canCreateProjects(role)" variant="primary" @click="ui.newProject = true"
                  >New project</UiButton
                >
                <UiButton as-child><NuxtLink to="/projects">Browse projects</NuxtLink></UiButton>
              </EmptyState>
            </div>
          </section>
        </div>
        <section aria-labelledby="activity-heading">
          <h2 id="activity-heading" class="mb-1.5 px-1 font-semibold">Recent activity</h2>
          <p v-if="!data.activity.length" class="px-1 text-xs text-subtle">
            Changes in your projects will be listed here.
          </p>
          <ol class="flex flex-col">
            <li v-for="entry in data.activity.slice(0, 10)" :key="entry.id" class="flex gap-2 px-1 py-1.5">
              <UserAvatar :name="entry.actor_name ?? 'System'" :path="entry.avatar_path" :size="20" />
              <p class="min-w-0 text-xs text-muted">
                <strong class="text-foreground">{{ entry.actor_name ?? 'Someone' }}</strong>{{ ' ' }}
                <NuxtLink
                  v-if="entry.task_id && entry.project_id"
                  :to="{ path: `/p/${entry.project_id}/board`, query: { task: entry.task_id } }"
                  class="hover:text-foreground hover:underline"
                  >{{ activityText(entry.action, entry.meta) }}</NuxtLink
                >
                <template v-else>{{ activityText(entry.action, entry.meta) }}</template>
                <span class="block text-[0.6875rem] text-subtle"
                  >{{ formatDistanceToNowStrict(parseISO(entry.created_at)) }} ago</span
                >
              </p>
            </li>
          </ol>
        </section>
      </div>
    </div>
  </div>
</template>
