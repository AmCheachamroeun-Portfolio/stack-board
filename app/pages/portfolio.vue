<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { PROJECT_HEALTH, type ProjectHealth } from '#shared/constants'
import { formatDate } from '#shared/utils/dates'
import { localizeDigits, t } from '#shared/utils/i18n'
import { percent } from '#shared/utils/tasks'
import { queryKeys } from '~/features/queryKeys'
import { useWorkspace } from '~/features/workspaces/queries'

interface PortfolioProject {
  id: string
  name: string
  key: string
  health: ProjectHealth | null
  due_date: string | null
  owner: string | null
  total: number
  completed: number
  overdue: number
  estimated_hours: number | null
  open_estimate_hours: number | null
  tracked_seconds: number
  pending: number
  milestone: { id: string; name: string; target_date: string } | null
  sprint: { id: string; name: string } | null
  last_activity: string | null
}

useHead({ title: () => t('Portfolio') })
const { id, workspace } = useWorkspace()
const db = useDb()
const { dateStyle } = usePrefs()
const today = useToday()
const search = ref('')
const term = refDebounced(
  computed(() => search.value.trim()),
  250,
)
const health = ref('')
const sort = ref('deadline')
const grouping = ref(false)
const detailed = ref(false)
const page = ref(0)
const size = 20
watch(
  [id, today, term, health, sort, grouping],
  () => {
    page.value = 0
  },
  { flush: 'sync' },
)
const options = computed(() => ({
  term: term.value,
  health: health.value,
  sort: sort.value,
  group: grouping.value,
  offset: page.value * size,
  today: today.value,
}))
const query = useQuery({
  queryKey: computed(() => [...queryKeys.portfolio.of(id.value), options.value] as const),
  enabled: () => !!id.value,
  queryFn: async ({ signal, queryKey: [, workspaceId, filters] }) =>
    (await unwrap(
      db
        .rpc('get_workspace_portfolio', {
          p_workspace: String(workspaceId),
          p_today: filters.today,
          p_query: filters.term,
          p_health: filters.health,
          p_sort: filters.sort,
          p_group_health: filters.group,
          p_offset: filters.offset,
        })
        .abortSignal(signal),
    )) as unknown as PortfolioProject[],
  refetchOnMount: 'always',
})
const groups = computed(() => {
  const grouped = new Map<string, PortfolioProject[]>()
  for (const project of query.data.value?.slice(0, size) ?? []) {
    const group = grouping.value ? (project.health ?? 'unreported') : ''
    const projects = grouped.get(group)
    if (projects) projects.push(project)
    else grouped.set(group, [project])
  }
  return [...grouped].map(([group, projects]) => ({
    group,
    label: group ? t(PROJECT_HEALTH.find((item) => item.value === group)?.label ?? 'Health not set') : t('Projects'),
    projects,
  }))
})
const hours = (value: number) => t('{count} h', { count: localizeDigits(Number(value.toFixed(1)).toString()) })
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('Portfolio') }}</h1>
      <span class="truncate text-xs text-subtle">{{ workspace?.name }}</span>
      <template #actions>
        <UiButton as-child variant="ghost" size="sm"
          ><NuxtLink to="/projects">{{ t('Projects') }}</NuxtLink></UiButton
        >
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div class="mx-auto max-w-5xl space-y-3">
        <div class="flex flex-wrap gap-2">
          <UiInput
            v-model="search"
            type="search"
            maxlength="120"
            class="min-w-32 flex-1"
            :aria-label="t('Find a project')"
            :placeholder="t('Find a project')"
          />
          <UiSelect v-model="health" :aria-label="t('Filter by project health')">
            <option value="">{{ t('All health statuses') }}</option>
            <option v-for="state in PROJECT_HEALTH" :key="state.value" :value="state.value">
              {{ t(state.label) }}
            </option>
            <option value="unreported">{{ t('Health not set') }}</option>
          </UiSelect>
          <UiSelect v-model="sort" :aria-label="t('Sort')">
            <option value="deadline">{{ t('Due date') }}</option>
            <option value="name">{{ t('Name') }}</option>
          </UiSelect>
          <UiButton size="sm" :aria-pressed="grouping" @click="grouping = !grouping">{{
            t('Group by health')
          }}</UiButton>
          <UiButton size="sm" :aria-pressed="detailed" @click="detailed = !detailed">{{ t('Detailed view') }}</UiButton>
        </div>
        <ErrorState v-if="query.error.value" :error="query.error.value" @retry="query.refetch()" />
        <UiSkeleton v-else-if="query.isPending.value" class="h-32" />
        <EmptyState v-else-if="!groups.length" :title="t('No matching projects')" />
        <section v-for="group in groups" v-else :key="group.group" :aria-label="group.label" class="space-y-2">
          <h2 v-if="grouping" class="px-1 text-sm font-semibold">{{ group.label }}</h2>
          <ul class="space-y-2">
            <li
              v-for="project in group.projects"
              :key="project.id"
              class="space-y-2 rounded-xl bg-surface p-3 shadow-card"
            >
              <div class="flex flex-wrap items-start justify-between gap-2">
                <NuxtLink :to="`/p/${project.id}/overview`" class="min-w-0 break-words font-semibold hover:underline">
                  <span class="mr-1 text-xs text-subtle">{{ project.key }}</span>{{ project.name }}
                </NuxtLink>
                <HealthBadge :health="project.health" />
              </div>
              <div class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
                <span>{{ t('{done}/{total} done', { done: project.completed, total: project.total }) }}</span>
                <span v-if="project.due_date">{{
                  t('Due {date}', { date: formatDate(project.due_date, dateStyle) })
                }}</span>
                <span v-if="project.overdue" class="text-destructive">{{
                  t('{count} overdue', { count: project.overdue })
                }}</span>
                <span v-if="project.owner">{{ t('Owner') }} · {{ project.owner }}</span>
              </div>
              <ProgressBar
                :value="percent(project.completed, project.total)"
                :label="t('{name} progress', { name: project.name })"
              />
              <dl v-if="detailed" class="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <dt class="text-subtle">{{ t('Estimated effort') }}</dt>
                  <dd>{{ project.estimated_hours === null ? '—' : hours(project.estimated_hours) }}</dd>
                </div>
                <div>
                  <dt class="text-subtle">{{ t('Open estimated effort') }}</dt>
                  <dd>{{ project.open_estimate_hours === null ? '—' : hours(project.open_estimate_hours) }}</dd>
                </div>
                <div>
                  <dt class="text-subtle">{{ t('Tracked time') }}</dt>
                  <dd>{{ hours(project.tracked_seconds / 3600) }}</dd>
                </div>
                <div>
                  <dt class="text-subtle">{{ t('Pending approvals') }}</dt>
                  <dd>{{ localizeDigits(String(project.pending)) }}</dd>
                </div>
                <div v-if="project.milestone">
                  <dt class="text-subtle">{{ t('Next milestone') }}</dt>
                  <dd>
                    <NuxtLink
                      :to="{ path: `/p/${project.id}/milestones`, query: { m: project.milestone.id } }"
                      class="text-primary hover:underline"
                    >
                      {{ project.milestone.name }} · {{ formatDate(project.milestone.target_date, dateStyle) }}
                    </NuxtLink>
                  </dd>
                </div>
                <div v-if="project.sprint">
                  <dt class="text-subtle">{{ t('Active sprint') }}</dt>
                  <dd>
                    <NuxtLink
                      :to="{ path: `/p/${project.id}/backlog`, query: { sprint: project.sprint.id } }"
                      class="text-primary hover:underline"
                    >
                      {{ project.sprint.name }}
                    </NuxtLink>
                  </dd>
                </div>
                <div v-if="project.last_activity">
                  <dt class="text-subtle">{{ t('Last activity') }}</dt>
                  <dd>{{ formatDate(project.last_activity, dateStyle) }}</dd>
                </div>
              </dl>
            </li>
          </ul>
        </section>
        <div v-if="page || (query.data.value?.length ?? 0) > size" class="flex gap-2">
          <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
          <UiButton size="sm" :disabled="(query.data.value?.length ?? 0) <= size" @click="page++">{{
            t('Next page')
          }}</UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
