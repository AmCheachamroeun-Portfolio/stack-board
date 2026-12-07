<script setup lang="ts">
import { Archive, ArchiveRestore, Ellipsis, FolderPlus, Plus, Settings, Star } from '@lucide/vue'
import { PROJECT_HEALTH } from '#shared/constants'
import type { ProjectSummary } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { t, msg } from '#shared/utils/i18n'
import { canCreateProjects, isAdmin } from '#shared/utils/permissions'
import { percent } from '#shared/utils/tasks'
import { useProjectActions, useProjects } from '~/features/projects/queries'
import { useWorkspace } from '~/features/workspaces/queries'
import type { MenuItem } from '~/utils/menu'

useHead({ title: () => t('Projects') })
const ui = useUiStore()
const route = useRoute()
const router = useRouter()
const { role, workspace } = useWorkspace()
const query = useProjects()
const actions = useProjectActions()
const userId = useUserId()
const { dateStyle } = usePrefs()
type Tab = 'active' | 'favorites' | 'archived'
const tabs: [Tab, string][] = [
  ['active', msg('Active')],
  ['favorites', msg('Favorites')],
  ['archived', msg('Archived')],
]
const tab = computed(() => (tabs.find(([t]) => t === route.query.tab)?.[0] ?? 'active') as Tab)
const search = ref('')
const list = computed(() =>
  (query.data.value ?? [])
    .filter((p) =>
      tab.value === 'archived' ? p.archived_at : !p.archived_at && (tab.value !== 'favorites' || p.is_favorite),
    )
    .filter((p) => `${p.name} ${p.key}`.toLowerCase().includes(search.value.trim().toLowerCase())),
)

const menu = (project: ProjectSummary): MenuItem[] => [
  {
    label: project.is_favorite ? t('Remove from favorites') : t('Add to favorites'),
    icon: Star,
    onSelect: () => actions.favorite.mutate({ id: project.id, value: !project.is_favorite }),
  },
  { label: t('Settings'), icon: Settings, onSelect: () => void navigateTo(`/p/${project.id}/settings`) },
  ...(isAdmin(role.value) || project.owner_id === userId.value
    ? [
        {
          label: project.archived_at ? t('Restore') : t('Archive'),
          icon: project.archived_at ? ArchiveRestore : Archive,
          onSelect: () =>
            actions.update.mutate({
              id: project.id,
              patch: { archived_at: project.archived_at ? null : new Date().toISOString() },
            }),
        },
      ]
    : []),
]
/** How many active projects carry each status, for the ones that need a look. */
const standing = computed(() => {
  if (tab.value === 'archived') return []
  return PROJECT_HEALTH.map((h) => ({ ...h, count: list.value.filter((p) => p.health === h.value).length })).filter(
    (h) => h.count,
  )
})
const empty = computed(
  () =>
    ({
      active: [t('No projects yet'), t('A project holds the board, tasks and sprints for one piece of work.')],
      favorites: [t('No favorites yet'), t('Star a project to keep it close in the sidebar.')],
      archived: [t('Nothing archived'), t('Archived projects are read only and can be restored.')],
    })[tab.value] as [string, string],
)
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('Projects') }}</h1>
      <span class="truncate text-xs text-subtle">{{ workspace?.name }}</span>
      <template #actions>
        <UiButton as-child size="sm" variant="ghost"
          ><NuxtLink to="/portfolio">{{ t('Portfolio') }}</NuxtLink></UiButton
        >
        <UiInput
          v-model="search"
          type="search"
          class="h-7 w-40 text-xs max-sm:hidden"
          :placeholder="t('Find a project')"
          :aria-label="t('Find a project')"
        />
        <UiButton v-if="canCreateProjects(role)" variant="primary" size="sm" @click="ui.newProject = true"
          ><Plus />{{ t('New project') }}</UiButton
        >
      </template>
      <template #toolbar>
        <div class="flex px-3 pb-2 sm:px-4">
          <div
            class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
            role="group"
            :aria-label="t('Show')"
          >
            <button
              v-for="[value, label] in tabs"
              :key="value"
              type="button"
              class="rounded-md px-2.5 py-1 text-xs font-medium text-muted aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
              :aria-pressed="tab === value"
              @click="router.replace({ query: value === 'active' ? {} : { tab: value } })"
            >
              {{ t(label) }}
            </button>
          </div>
        </div>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
      <div
        v-else-if="!query.data.value"
        class="mx-auto flex max-w-5xl flex-col gap-2"
        role="status"
        :aria-label="t('Loading')"
      >
        <UiSkeleton v-for="n in 4" :key="n" class="h-14" />
      </div>
      <div v-else-if="!list.length" class="mx-auto max-w-5xl rounded-xl bg-surface shadow-card">
        <EmptyState
          :icon="FolderPlus"
          :title="search ? t('No matching projects') : empty[0]"
          :description="search ? undefined : empty[1]"
        >
          <UiButton
            v-if="tab === 'active' && !search && canCreateProjects(role)"
            variant="primary"
            @click="ui.newProject = true"
            >{{ t('New project') }}</UiButton
          >
        </EmptyState>
      </div>
      <p
        v-if="query.data.value && list.length && standing.length"
        class="mx-auto mb-2 flex max-w-5xl flex-wrap gap-x-3 text-xs text-muted tabular-nums"
        :aria-label="t('Project statuses')"
      >
        <span v-for="h in standing" :key="h.value"
          ><span class="font-semibold text-foreground">{{ h.count }}</span> {{ t(h.label).toLowerCase() }}</span
        >
      </p>
      <ul
        v-if="query.data.value && list.length"
        class="mx-auto max-w-5xl overflow-hidden rounded-xl bg-surface shadow-card"
      >
        <li
          v-for="project in list"
          :key="project.id"
          class="flex items-center gap-2 border-b pr-2 last:border-b-0 hover:bg-hover"
        >
          <NuxtLink :to="`/p/${project.id}`" class="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5">
            <EntityIcon :icon="project.icon" :color="project.color" :size="32" />
            <span class="min-w-0 flex-1">
              <span class="flex items-center gap-2"
                ><span class="truncate font-medium">{{ project.name }}</span
                ><span class="text-[0.6875rem] text-subtle">{{ project.key }}</span
                ><span
                  v-if="project.visibility === 'restricted'"
                  class="rounded-sm bg-active px-1 text-[0.6875rem] text-muted"
                  >{{ t('Restricted') }}</span
                ><HealthBadge :health="project.health"
              /></span>
              <span class="block truncate text-xs text-muted">{{ project.description || t('No description') }}</span>
            </span>
            <span class="w-24 shrink-0 text-xs text-subtle max-md:hidden"
              ><template v-if="project.due_date">{{
                t('Due {date}', { date: formatDate(project.due_date, dateStyle) })
              }}</template></span
            >
            <span class="w-36 shrink-0 max-sm:hidden"
              ><span class="mb-1 flex justify-between text-[0.6875rem] text-muted tabular-nums"
                ><span>{{
                  t('{done}/{total} done', { done: project.completed_count, total: project.task_count })
                }}</span
                ><span>{{ percent(project.completed_count, project.task_count) }}%</span></span
              ><ProgressBar
                :value="percent(project.completed_count, project.task_count)"
                :label="t('{name} progress', { name: project.name })"
            /></span>
          </NuxtLink>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Favorite {name}', { name: project.name })"
            :aria-pressed="project.is_favorite"
            @click="actions.favorite.mutate({ id: project.id, value: !project.is_favorite })"
            ><Star :class="project.is_favorite && 'fill-current text-(--c-amber)'"
          /></UiButton>
          <ActionMenu :items="menu(project)" align="end"
            ><UiButton variant="ghost" size="icon-sm" :aria-label="t('{name} options', { name: project.name })"
              ><Ellipsis /></UiButton
          ></ActionMenu>
        </li>
      </ul>
    </div>
  </div>
</template>
