<script setup lang="ts">
import {
  Bell,
  CalendarCheck,
  ChartGantt,
  CircleCheckBig,
  FileText,
  FolderPlus,
  Gauge,
  House,
  Layers,
  Monitor,
  Moon,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Sun,
  Target,
  Trash2,
  UserRound,
} from '@lucide/vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import type { Component } from 'vue'
import type { SearchResults } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { canCreateProjects } from '#shared/utils/permissions'
import { taskKey } from '#shared/utils/tasks'
import { useProjects } from '~/features/projects/queries'
import { useSwitchWorkspace, useWorkspace } from '~/features/workspaces/queries'
import { useRecentTasks } from '~/features/summary/queries'
import { queryKeys } from '~/features/queryKeys'

interface Command {
  id: string
  group: string
  label: string
  detail?: string
  icon?: Component
  color?: string
  run: () => unknown
}

const ui = useUiStore()
const db = useDb()
const route = useRoute()
const { context, workspace, id: workspaceId, role } = useWorkspace()
const switchWorkspace = useSwitchWorkspace()
const projects = useProjects()
const { setTheme } = useTheme()
const query = ref('')
const term = refDebounced(
  computed(() => query.value.trim()),
  220,
)
const index = ref(0)
const list = ref<HTMLElement>()
const actor = useUserId()
const client = useQueryClient()
const history = useQuery({
  queryKey: computed(() => queryKeys.searchHistory.of(actor.value, workspaceId.value)),
  enabled: () => ui.palette && !!actor.value && !!workspaceId.value,
  queryFn: ({ signal }) =>
    unwrap(
      db
        .from('workspace_search_history')
        .select('term')
        .eq('user_id', actor.value!)
        .eq('workspace_id', workspaceId.value!)
        .order('searched_at', { ascending: false })
        .order('term_key')
        .limit(5)
        .abortSignal(signal),
    ),
})
const updateHistory = useMutation({
  meta: { silent: true },
  mutationFn: (input: { user: string; workspace: string; term: string | null }) =>
    check(db.rpc('update_workspace_search_history', { p_workspace: input.workspace, p_term: input.term })),
  onSuccess: (_data, input) =>
    client.invalidateQueries({ queryKey: queryKeys.searchHistory.of(input.user, input.workspace) }),
})
const historyError = ref('')
watch([workspaceId, actor, () => ui.palette], () => {
  historyError.value = ''
})
function clearHistory() {
  historyError.value = ''
  const user = actor.value
  const workspace = workspaceId.value
  if (user && workspace && !updateHistory.isPending.value) {
    updateHistory.mutate(
      { user, workspace, term: null },
      {
        onError: (error) => {
          historyError.value = toMessage(error)
        },
      },
    )
  }
}
const recent = useRecentTasks(
  workspaceId,
  8,
  computed(() => ui.palette && !query.value.trim()),
)

const search = useQuery({
  queryKey: queryKeys.search.of(workspaceId, term),
  queryFn: async () =>
    (await unwrap(
      db.rpc('search_workspace', { p_workspace: workspaceId.value!, p_query: term.value }),
    )) as unknown as SearchResults,
  enabled: () => ui.palette && !!workspaceId.value && term.value.length >= 2,
  staleTime: 15_000,
})

const planning = useQuery({
  queryKey: computed(() => [...queryKeys.search.of(workspaceId.value, term.value), 'planning']),
  queryFn: () => unwrap(db.rpc('search_workspace_items', { p_workspace: workspaceId.value!, p_query: term.value })),
  enabled: () => ui.palette && !!workspaceId.value && term.value.length >= 2,
  staleTime: 15_000,
})

const planningCommand = (item: NonNullable<typeof planning.data.value>[number]): Command => {
  const root = `/p/${item.project_id}`
  const target =
    item.kind === 'note'
      ? { path: `${root}/notes`, query: { note: item.id } }
      : item.kind === 'milestone'
        ? { path: `${root}/milestones`, query: { m: item.id } }
        : item.kind === 'goal'
          ? { path: `${root}/goals`, query: { goal: item.id } }
          : { path: `${root}/backlog`, query: { sprint: item.id } }

  return {
    id: `${item.kind}-${item.id}`,
    group:
      item.kind === 'note'
        ? t('Project notes')
        : item.kind === 'milestone'
          ? t('Milestones')
          : item.kind === 'goal'
            ? t('Project goals')
            : t('Sprints'),
    label: item.title,
    detail: item.project_name,
    icon: item.kind === 'note' ? FileText : item.kind === 'goal' ? Target : CalendarCheck,
    run: () => navigateTo(target),
  }
}

const staticCommands = computed<Command[]>(() => {
  const go = (id: string, label: string, to: string, icon: Component): Command => ({
    id,
    group: t('Go to'),
    label,
    icon,
    run: () => navigateTo(to),
  })
  const items: Command[] = []
  if (route.params.projectId)
    items.push({
      id: 'new-task',
      group: t('Actions'),
      label: t('Create task in this project'),
      detail: 'C',
      icon: Plus,
      run: () => {
        ui.composer = {}
      },
    })
  if (canCreateProjects(role.value))
    items.push({
      id: 'new-project',
      group: t('Actions'),
      label: t('Create project'),
      icon: FolderPlus,
      run: () => {
        ui.newProject = true
      },
    })
  items.push(
    {
      id: 'new-ws',
      group: t('Actions'),
      label: t('Create workspace'),
      icon: Layers,
      run: () => {
        ui.newWorkspace = true
      },
    },
    {
      id: 'sidebar',
      group: t('Actions'),
      label: t('Toggle sidebar'),
      detail: '[',
      icon: PanelLeft,
      run: () => {
        ui.sidebarCollapsed = !ui.sidebarCollapsed
      },
    },
    go('home', t('Home'), '/', House),
    go('mine', t('My Tasks'), '/my-tasks', CircleCheckBig),
    go('workload', t('Workload'), '/workload', Gauge),
    go('roadmap', t('Roadmap'), '/roadmap', ChartGantt),
    go('weekly', t('Weekly summary'), '/weekly', CalendarCheck),
    go('inbox', t('Inbox'), '/inbox', Bell),
    go('projects', t('Projects'), '/projects', Layers),
    go('portfolio', t('Portfolio'), '/portfolio', Layers),
    go('ws', t('Workspace settings'), '/settings/workspace', Settings),
    go('account', t('Account settings'), '/settings/account', UserRound),
    ...(projects.data.value ?? [])
      .filter((p) => !p.archived_at)
      .map((p) => ({
        id: `p-${p.id}`,
        group: t('Projects'),
        label: p.name,
        detail: p.key,
        color: p.color,
        run: () => navigateTo(`/p/${p.id}/board`),
      })),
    ...(context.data.value?.workspaces ?? [])
      .filter((w) => w.id !== workspace.value?.id)
      .map((w) => ({
        id: `w-${w.id}`,
        group: t('Switch workspace'),
        label: w.name,
        color: w.color,
        run: async () => {
          await switchWorkspace(w.id)
          await navigateTo('/')
        },
      })),
    { id: 't-light', group: t('Theme'), label: t('Use light theme'), icon: Sun, run: () => setTheme('light') },
    { id: 't-dark', group: t('Theme'), label: t('Use dark theme'), icon: Moon, run: () => setTheme('dark') },
    { id: 't-system', group: t('Theme'), label: t('Match system theme'), icon: Monitor, run: () => setTheme('system') },
  )
  return items
})

const results = computed<Command[]>(() => {
  const text = query.value.trim().toLowerCase()
  if (!text)
    return [
      ...(history.error.value ? [] : (history.data.value ?? [])).map((item, position): Command => ({
        id: `recent-search-${position}`,
        group: t('Recent searches'),
        label: item.term,
        icon: Search,
        run: () => {
          query.value = item.term
        },
      })),
      ...(recent.data.value ?? []).slice(0, 5).map((task): Command => ({
        id: `recent-task-${task.id}`,
        group: t('Recently viewed tasks'),
        label: task.title,
        detail: taskKey(task.project_key, task.number),
        color: task.project_color,
        run: () => navigateTo(`/t/${task.id}`),
      })),
      ...staticCommands.value.filter((command) => command.group !== t('Theme')),
    ]
  const matched = staticCommands.value.filter(
    (c) => c.group !== t('Projects') && `${c.label} ${c.group}`.toLowerCase().includes(text),
  )
  const current = text.length >= 2 && text === term.value.toLowerCase()
  const found = current && !search.error.value ? search.data.value : undefined
  const planned = current && !planning.error.value ? planning.data.value : undefined
  return [
    ...(found?.tasks.map((task) => ({
      id: task.id,
      group: t('Tasks'),
      label: task.title,
      detail: taskKey(task.project_key, task.number),
      color: task.project_color,
      run: () => navigateTo(`/p/${task.project_id}/board?task=${task.id}`),
    })) ?? []),
    ...(found?.projects.map((p) => ({
      id: p.id,
      group: t('Projects'),
      label: p.name,
      detail: p.key,
      color: p.color,
      run: () => navigateTo(`/p/${p.id}/board`),
    })) ?? []),
    ...(found?.members.map((m) => ({
      id: m.id,
      group: t('People'),
      label: m.full_name,
      detail: m.email,
      icon: UserRound,
      run: () => navigateTo('/settings/workspace?tab=members'),
    })) ?? []),
    ...(planned?.map(planningCommand) ?? []),
    ...matched,
  ]
})
const grouped = computed(() =>
  results.value.reduce<{ group: string; items: (Command & { at: number })[] }[]>((groups, command, at) => {
    let target = groups.find((g) => g.group === command.group)
    if (!target) groups.push((target = { group: command.group, items: [] }))
    target.items.push({ ...command, at })
    return groups
  }, []),
)
/** Rows in on-screen order, which is the order the arrow keys must follow. */
const ordered = computed(() => grouped.value.flatMap((g) => g.items))

watch(
  () => ui.palette,
  (open) => {
    if (open) {
      query.value = ''
      index.value = 0
    }
  },
)
watch(ordered, () => {
  index.value = Math.min(index.value, Math.max(ordered.value.length - 1, 0))
})
watch(query, () => {
  index.value = 0
})

function run(command?: Command) {
  if (!command) return
  if (command.id.startsWith('recent-search-')) {
    void command.run()
    return
  }
  const previous = query.value.trim()
  if (previous.length >= 2 && actor.value && workspaceId.value && !updateHistory.isPending.value)
    updateHistory.mutate({ user: actor.value, workspace: workspaceId.value, term: previous })
  ui.palette = false
  void command.run()
}
function onKey(event: KeyboardEvent) {
  const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
  if (step) {
    event.preventDefault()
    index.value = (index.value + step + ordered.value.length) % Math.max(ordered.value.length, 1)
    void nextTick(() => list.value?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }))
  } else if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    run(ordered.value[index.value])
  }
}
</script>

<template>
  <DialogRoot v-model:open="ui.palette">
    <DialogPortal>
      <DialogOverlay class="anim-overlay fixed inset-0 z-(--z-modal) bg-(--overlay)" />
      <DialogContent
        class="anim-pop glass-float fixed inset-x-3 top-[12dvh] z-(--z-modal) mx-auto flex max-h-[64dvh] max-w-xl flex-col overflow-hidden rounded-xl"
        :aria-describedby="undefined"
      >
        <DialogTitle class="sr-only">{{ t('Search and commands') }}</DialogTitle>
        <div class="flex items-center gap-2.5 border-b px-3.5">
          <Search class="size-4 text-subtle" aria-hidden="true" />
          <input
            v-model="query"
            autofocus
            maxlength="120"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            :aria-activedescendant="ordered[index] ? `cmd-${ordered[index]!.id}` : undefined"
            :aria-label="t('Search tasks, projects and people, or run a command')"
            :placeholder="t('Search or run a command…')"
            class="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-subtle max-sm:text-base"
            @keydown="onKey"
          />
          <UiButton
            v-if="!query.trim() && !history.error.value && history.data.value?.length"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Clear recent searches')"
            :title="t('Clear recent searches')"
            :disabled="updateHistory.isPending.value"
            @click="clearHistory"
            ><Trash2
          /></UiButton>
          <span
            v-if="search.isFetching.value || planning.isFetching.value"
            class="text-[0.6875rem] text-subtle"
            role="status"
            >{{ t('Searching…') }}</span
          >
        </div>
        <p v-if="historyError" class="px-3 py-1 text-xs text-destructive" role="alert">{{ historyError }}</p>
        <div id="palette-list" ref="list" role="listbox" class="min-h-0 overflow-y-auto p-1.5">
          <div v-for="group in grouped" :key="group.group" role="group" :aria-label="group.group">
            <div class="px-2 pt-2 pb-1 text-[0.6875rem] font-medium text-subtle">{{ group.group }}</div>
            <button
              v-for="command in group.items"
              :id="`cmd-${command.id}`"
              :key="command.id"
              type="button"
              role="option"
              tabindex="-1"
              :aria-selected="ordered[index]?.id === command.id"
              class="flex h-8.5 w-full items-center gap-2.5 rounded-md px-2 text-left aria-selected:bg-active"
              @mousemove="index = ordered.findIndex((c) => c.id === command.id)"
              @click="run(command)"
            >
              <component :is="command.icon" v-if="command.icon" class="size-4 text-muted" aria-hidden="true" />
              <span
                v-else
                class="mx-0.75 size-2.5 rounded-[3px]"
                :style="{ background: colorVar(command.color) }"
                aria-hidden="true"
              />
              <span class="min-w-0 flex-1 truncate">{{ command.label }}</span>
              <span v-if="command.detail" class="max-w-40 truncate text-[0.6875rem] text-subtle">{{
                command.detail
              }}</span>
            </button>
          </div>
          <p v-if="search.error.value" class="px-2 py-4 text-center text-xs text-destructive" role="alert">
            {{ toMessage(search.error.value) }}
          </p>
          <p
            v-else-if="!ordered.length && !search.isFetching.value && !planning.isFetching.value"
            class="px-2 py-8 text-center text-muted"
          >
            {{ t('No matches for “{query}”.', { query }) }}
          </p>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>
