<script setup lang="ts">
import {
  Archive,
  Bell,
  CalendarCheck,
  ChartGantt,
  ChevronsUpDown,
  CircleCheckBig,
  Clock,
  Folder,
  Gauge,
  House,
  Languages,
  LogOut,
  Monitor,
  MonitorDown,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings,
  Star,
  StarOff,
  Sun,
  SunMoon,
  UserRound,
} from '@lucide/vue'
import type { ProjectSummary } from '#shared/types/models'
import { t, LOCALE_NAMES, LOCALES } from '#shared/utils/i18n'
import { canCreateProjects } from '#shared/utils/permissions'
import { useUnreadCount } from '~/features/notifications/queries'
import { useProjectActions, useProjects } from '~/features/projects/queries'
import { useSwitchWorkspace, useWorkspace } from '~/features/workspaces/queries'
import type { MenuItem } from '~/utils/menu'

const props = defineProps<{ mobile?: boolean }>()
const ui = useUiStore()
const route = useRoute()
const { context, workspace, role } = useWorkspace()
const switchWorkspace = useSwitchWorkspace()
const projects = useProjects()
const actions = useProjectActions()
const unread = useUnreadCount()
const { preference, setTheme } = useTheme()
const signOut = useSignOut()
const { canInstall, install } = useInstall()
const collapsed = computed(() => !props.mobile && ui.sidebarCollapsed)

const active = computed(() => projects.data.value?.filter((p) => !p.archived_at) ?? [])
const favorites = computed(() => active.value.filter((p) => p.is_favorite))
const others = computed(() => active.value.filter((p) => !p.is_favorite))
const sections = computed(() =>
  [
    { title: t('Favorites'), items: favorites.value },
    { title: t('Projects'), items: others.value, add: canCreateProjects(role.value) },
  ].filter((s) => s.items.length || s.add),
)

const workspaceMenu = computed<MenuItem[]>(() => [
  { heading: true, label: t('Workspaces') },
  ...(context.data.value?.workspaces ?? []).map((w) => ({
    label: w.archived_at ? t('{name} (archived)', { name: w.name }) : w.name,
    color: w.color,
    checked: w.id === workspace.value?.id,
    onSelect: async () => {
      await switchWorkspace(w.id)
      await navigateTo('/')
    },
  })),
  { separator: true },
  {
    label: t('New workspace'),
    icon: Plus,
    onSelect: () => {
      ui.newWorkspace = true
    },
  },
])
const themeMenu = computed<MenuItem[]>(() =>
  (
    [
      ['light', t('Light'), Sun],
      ['dark', t('Dark'), Moon],
      ['system', t('System'), Monitor],
    ] as const
  ).map(([value, label, icon]) => ({
    label,
    icon,
    checked: preference.value === value,
    onSelect: () => setTheme(value),
  })),
)
const { locale, change: changeLocale } = useLocale()
const languageMenu = computed<MenuItem[]>(() =>
  LOCALES.map((code) => ({
    label: LOCALE_NAMES[code],
    checked: locale.value === code,
    onSelect: () => void changeLocale(code),
  })),
)
const userMenu = computed<MenuItem[]>(() => [
  { label: t('Account settings'), icon: UserRound, onSelect: () => void navigateTo('/settings/account') },
  { label: t('Theme'), icon: SunMoon, children: themeMenu.value },
  { label: t('Language'), icon: Languages, children: languageMenu.value },
  ...(canInstall.value ? [{ label: t('Install app'), icon: MonitorDown, onSelect: () => void install() }] : []),
  { separator: true },
  { label: t('Sign out'), icon: LogOut, onSelect: () => void signOut() },
])
const projectMenu = (p: ProjectSummary): MenuItem[] => [
  { label: t('Open board'), icon: Folder, onSelect: () => void navigateTo(`/p/${p.id}/board`) },
  {
    label: p.is_favorite ? t('Remove from favorites') : t('Add to favorites'),
    icon: p.is_favorite ? StarOff : Star,
    onSelect: () => actions.favorite.mutate({ id: p.id, value: !p.is_favorite }),
  },
  { label: t('Project settings'), icon: Settings, onSelect: () => void navigateTo(`/p/${p.id}/settings`) },
]

/** Arrow keys move through the sidebar, like a native source list. */
function roam(event: KeyboardEvent) {
  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return
  const items = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>('a[data-nav], button[data-nav]')]
  const index = items.indexOf(document.activeElement as HTMLElement)
  if (index === -1) return
  event.preventDefault()
  items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus()
}

const item =
  'group flex h-7.5 w-full items-center gap-2 rounded-md px-2 text-left text-muted transition-colors hover:bg-hover hover:text-foreground aria-[current=page]:bg-active aria-[current=page]:font-medium aria-[current=page]:text-foreground [&>svg]:size-4 [&>svg]:shrink-0'
const current = (path: string) => (route.path === path ? 'page' : undefined)
function openSearch() {
  ui.mobileNav = false
  ui.palette = true
}
</script>

<template>
  <aside
    class="z-(--z-sidebar) flex h-full shrink-0 flex-col border-r border-(--glass-border) transition-[width] duration-200 ease-(--ease)"
    :class="[collapsed ? 'w-13' : 'w-60', mobile ? 'bg-(--glass-solid) shadow-float' : 'glass']"
    :aria-label="t('Sidebar')"
  >
    <div class="flex h-12 items-center gap-2 px-3" :class="collapsed && 'justify-center px-0'">
      <NuxtLink v-if="!collapsed" to="/" class="mr-auto"><StackLogo :size="22" wordmark /></NuxtLink>
      <UiButton
        v-if="!mobile"
        variant="ghost"
        size="icon-sm"
        :aria-label="collapsed ? t('Expand sidebar') : t('Collapse sidebar')"
        :aria-expanded="!collapsed"
        @click="ui.sidebarCollapsed = !ui.sidebarCollapsed"
      >
        <PanelLeftOpen v-if="collapsed" /><PanelLeftClose v-else />
      </UiButton>
    </div>

    <div class="px-2">
      <ActionMenu :items="workspaceMenu">
        <button
          type="button"
          class="flex h-9 w-full items-center gap-2 rounded-lg bg-surface/70 px-1.5 text-left shadow-card hover:bg-surface"
          :class="collapsed && 'justify-center bg-transparent shadow-none'"
          :aria-label="t('Workspace: {name}. Switch workspace', { name: workspace?.name ?? t('loading') })"
        >
          <EntityIcon :icon="workspace?.icon" :color="workspace?.color" :logo-path="workspace?.logo_path" :size="24" />
          <template v-if="!collapsed">
            <span class="min-w-0 flex-1 truncate font-medium">{{ workspace?.name ?? '…' }}</span>
            <ChevronsUpDown class="size-3.5 text-subtle" aria-hidden="true" />
          </template>
        </button>
      </ActionMenu>
    </div>

    <nav
      class="mt-3 flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-2"
      :aria-label="t('Main')"
      @keydown="roam"
    >
      <NuxtLink
        to="/"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/')"
        :title="collapsed ? t('Home') : undefined"
        ><House /><span :class="collapsed && 'sr-only'">{{ t('Home') }}</span></NuxtLink
      >
      <NuxtLink
        to="/my-tasks"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/my-tasks')"
        :title="collapsed ? t('My Tasks') : undefined"
        ><CircleCheckBig /><span :class="collapsed && 'sr-only'">{{ t('My Tasks') }}</span></NuxtLink
      >
      <NuxtLink
        to="/time"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/time')"
        :title="collapsed ? t('Time') : undefined"
        ><Clock /><span :class="collapsed && 'sr-only'">{{ t('Time') }}</span></NuxtLink
      >
      <NuxtLink
        to="/workload"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/workload')"
        :title="collapsed ? t('Workload') : undefined"
        ><Gauge /><span :class="collapsed && 'sr-only'">{{ t('Workload') }}</span></NuxtLink
      >
      <NuxtLink
        to="/roadmap"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/roadmap')"
        :title="collapsed ? t('Roadmap') : undefined"
        ><ChartGantt /><span :class="collapsed && 'sr-only'">{{ t('Roadmap') }}</span></NuxtLink
      >
      <NuxtLink
        to="/weekly"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/weekly')"
        :title="collapsed ? t('Weekly summary') : undefined"
        ><CalendarCheck /><span :class="collapsed && 'sr-only'">{{ t('Weekly summary') }}</span></NuxtLink
      >
      <NuxtLink
        to="/inbox"
        data-nav
        :class="[item, 'relative', collapsed && 'justify-center']"
        :aria-current="current('/inbox')"
        :title="collapsed ? t('Inbox') : undefined"
      >
        <Bell /><span :class="collapsed ? 'sr-only' : 'flex-1'">{{ t('Inbox') }}</span>
        <span
          v-if="unread.data.value"
          :class="
            collapsed
              ? 'absolute top-1 right-1.5 size-1.5 rounded-full bg-primary'
              : 'text-[0.6875rem] font-semibold text-primary tabular-nums'
          "
        >
          <span :class="collapsed && 'sr-only'">{{ unread.data.value > 99 ? '99+' : unread.data.value }}</span><span
            class="sr-only"
          >
            {{ t('unread') }}</span
          >
        </span>
      </NuxtLink>
      <button
        type="button"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :title="collapsed ? t('Search') : undefined"
        @click="openSearch"
      >
        <Search /><span :class="collapsed ? 'sr-only' : 'flex-1'">{{ t('Search') }}</span
        ><kbd v-if="!collapsed" class="font-sans text-[0.6875rem] text-subtle">⌘K</kbd>
      </button>
      <NuxtLink
        to="/projects"
        data-nav
        :class="[item, collapsed && 'justify-center']"
        :aria-current="route.path === '/projects' && !route.query.tab ? 'page' : undefined"
        :title="collapsed ? t('All projects') : undefined"
        ><Folder /><span :class="collapsed && 'sr-only'">{{ t('All projects') }}</span></NuxtLink
      >

      <div v-if="projects.isLoading.value" class="mt-4 flex flex-col gap-2 px-2">
        <UiSkeleton v-for="n in 3" :key="n" class="h-4" />
      </div>
      <template v-for="section in sections" :key="section.title">
        <div class="mt-4 mb-1 flex h-5 items-center justify-between px-2" :class="collapsed && 'justify-center'">
          <h2 v-if="!collapsed" class="text-[0.6875rem] font-medium text-subtle">{{ section.title }}</h2>
          <UiButton
            v-if="section.add"
            variant="ghost"
            size="icon-sm"
            class="size-5"
            :aria-label="t('New project')"
            @click="ui.newProject = true"
            ><Plus
          /></UiButton>
        </div>
        <ContextActions v-for="p in section.items" :key="p.id" :items="projectMenu(p)">
          <NuxtLink
            :to="`/p/${p.id}/board`"
            data-nav
            :class="[item, collapsed && 'justify-center']"
            :aria-current="route.params.projectId === p.id ? 'page' : undefined"
            :title="collapsed ? p.name : undefined"
          >
            <EntityIcon :icon="p.icon" :color="p.color" :size="18" /><span
              :class="collapsed ? 'sr-only' : 'truncate'"
              >{{ p.name }}</span
            >
          </NuxtLink>
        </ContextActions>
        <p
          v-if="section.add && !section.items.length && !favorites.length && !collapsed && !projects.isLoading.value"
          class="px-2 text-xs text-subtle"
        >
          {{ t('No projects yet.') }}
        </p>
      </template>
      <NuxtLink
        v-if="projects.data.value?.some((p) => p.archived_at)"
        to="/projects?tab=archived"
        data-nav
        :class="[item, 'mt-2', collapsed && 'justify-center']"
        :title="collapsed ? t('Archived projects') : undefined"
        ><Archive /><span :class="collapsed && 'sr-only'">{{ t('Archived') }}</span></NuxtLink
      >
    </nav>

    <div class="flex flex-col gap-px border-t border-(--glass-border) p-2">
      <TimerIndicator :variant="collapsed ? 'stacked' : 'row'" class="mb-1" />
      <NuxtLink
        to="/settings/workspace"
        :class="[item, collapsed && 'justify-center']"
        :aria-current="current('/settings/workspace')"
        :title="collapsed ? t('Workspace settings') : undefined"
        ><Settings /><span :class="collapsed && 'sr-only'">{{ t('Workspace settings') }}</span></NuxtLink
      >
      <div class="flex items-center gap-1" :class="collapsed && 'flex-col'">
        <ActionMenu :items="userMenu">
          <button
            type="button"
            :class="[item, 'h-9 min-w-0 flex-1', collapsed && 'justify-center']"
            :aria-label="t('Account menu')"
          >
            <UserAvatar
              :name="context.data.value?.profile.full_name"
              :path="context.data.value?.profile.avatar_path"
              :size="22"
            />
            <span v-if="!collapsed" class="truncate text-foreground">{{ context.data.value?.profile.full_name }}</span>
          </button>
        </ActionMenu>
        <ActionMenu :items="themeMenu" align="end">
          <UiButton variant="ghost" size="icon" :aria-label="t('Theme')"><SunMoon /></UiButton>
        </ActionMenu>
      </div>
    </div>
  </aside>
</template>
