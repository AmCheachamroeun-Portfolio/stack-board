<script setup lang="ts">
import { Archive, ChevronRight, Download, Ellipsis, Plus, Settings, Star, Upload, UserPlus, WifiOff } from '@lucide/vue'
import type { Board } from '#shared/types/models'
import { exportTasks } from '#shared/utils/csv'
import { subtaskProgress } from '#shared/utils/tasks'
import { createVisibleTasks, projectContextKey } from '~/features/projects/context'
import { useProjectActions, useProjects } from '~/features/projects/queries'
import { useBoard } from '~/features/tasks/board'
import { useTaskMutations } from '~/features/tasks/mutations'
import { useSwitchWorkspace, useWorkspace } from '~/features/workspaces/queries'
import { Github } from '~/utils/brandIcons'
import type { MenuItem } from '~/utils/menu'

definePageMeta({ key: (route) => String(route.params.projectId) })
const route = useRoute()
const projectId = computed(() => String(route.params.projectId))
const query = useBoard(projectId)
const board = computed(() => query.data.value)
const visible = createVisibleTasks(projectId, board)
const tasks = useTaskMutations(projectId)
const { online, status } = useProjectRealtime(projectId)
const subtasks = computed(() => subtaskProgress(board.value?.tasks ?? []))
provide(projectContextKey, { projectId, board: board as Ref<Board>, visible, tasks, online, subtasks })

const ui = useUiStore()
const composerUsed = useOnceTrue(() => ui.composer)
const db = useDb()
const userId = useUserId()
const { workspace, context } = useWorkspace()
const switchWorkspace = useSwitchWorkspace()
const projects = useProjects()
const actions = useProjectActions()
const favorite = computed(() => projects.data.value?.find((p) => p.id === projectId.value)?.is_favorite ?? false)
const taskId = computed(() => (typeof route.query.task === 'string' ? route.query.task : null))
useHead({ title: () => board.value?.project.name ?? 'Project' })

// A deep link may point into another workspace the user belongs to; follow it.
watch(
  () => board.value?.project.workspace_id,
  (id) => {
    if (id && workspace.value && id !== workspace.value.id && context.data.value?.workspaces.some((w) => w.id === id))
      void switchWorkspace(id)
  },
  { immediate: true },
)
// Record the visit only once the board has loaded, so a link without access never attempts a write.
onMounted(() =>
  watch(
    [userId, () => board.value?.project.id],
    ([id, loaded]) => {
      if (id && loaded === projectId.value)
        void db
          .from('project_visits')
          .upsert({ user_id: id, project_id: loaded, visited_at: new Date().toISOString() })
          .then(() => {})
    },
    { immediate: true },
  ),
)

const importing = ref(false)
const importUsed = useOnceTrue(() => importing.value)
function downloadCsv() {
  const { project } = board.value!
  // The byte order mark makes spreadsheet apps read the file as UTF-8, which Khmer and accents need.
  const url = URL.createObjectURL(new Blob(['\uFEFF', exportTasks(board.value!)], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: `${project.key}-tasks.csv` })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const repositories = computed(() =>
  (board.value?.repositories ?? []).map((r) => ({ label: `${r.repo_owner}/${r.repo_name}`, href: r.url })),
)
const repositoryMenu = computed<MenuItem[]>(() =>
  repositories.value.map((r) => ({
    label: r.label,
    icon: Github,
    onSelect: () => void window.open(r.href, '_blank', 'noopener,noreferrer'),
  })),
)

const onlineIds = computed(() => online.value.filter((id) => id !== userId.value))
const menu = computed<MenuItem[]>(() => [
  { label: 'Project settings', icon: Settings, onSelect: () => void navigateTo(`/p/${projectId.value}/settings`) },
  ...repositoryMenu.value,
  {
    label: favorite.value ? 'Remove from favorites' : 'Add to favorites',
    icon: Star,
    onSelect: () => actions.favorite.mutate({ id: projectId.value, value: !favorite.value }),
  },
  ...(board.value ? [{ label: 'Export tasks as CSV', icon: Download, onSelect: downloadCsv }] : []),
  ...(board.value?.can_edit
    ? [
        {
          label: 'Import tasks from CSV…',
          icon: Upload,
          onSelect: () => {
            importing.value = true
          },
        },
      ]
    : []),
  ...(board.value?.can_manage
    ? [
        {
          label: board.value.project.archived_at ? 'Restore project' : 'Archive project',
          icon: Archive,
          onSelect: () =>
            actions.update.mutate({
              id: projectId.value,
              patch: { archived_at: board.value!.project.archived_at ? null : new Date().toISOString() },
            }),
        },
      ]
    : []),
])
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <div class="flex min-w-0 flex-1 flex-col">
      <PageHeader>
        <NuxtLink to="/projects" class="truncate text-muted hover:text-foreground max-sm:hidden">{{
          workspace?.name
        }}</NuxtLink>
        <ChevronRight class="size-3.5 shrink-0 text-subtle max-sm:hidden" aria-hidden="true" />
        <template v-if="board">
          <EntityIcon :icon="board.project.icon" :color="board.project.color" :size="20" />
          <h1 class="truncate text-[0.8125rem] font-semibold">{{ board.project.name }}</h1>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="favorite ? 'Remove from favorites' : 'Add to favorites'"
            :aria-pressed="favorite"
            @click="actions.favorite.mutate({ id: projectId, value: !favorite })"
            ><Star :class="favorite && 'fill-current text-(--c-amber)'"
          /></UiButton>
          <span v-if="board.project.archived_at" class="text-xs text-warning">Archived · read only</span>
          <span v-else-if="!board.can_edit" class="text-xs text-subtle">View only</span>
        </template>
        <template #actions>
          <span
            v-if="status === 'offline'"
            class="flex items-center gap-1 text-xs text-warning"
            role="status"
            title="Live updates are paused. Reconnecting."
            ><WifiOff class="size-3.5" aria-hidden="true" /><span class="max-sm:sr-only">Reconnecting</span></span
          >
          <template v-if="board">
            <div v-if="onlineIds.length" class="flex items-center gap-1.5 max-lg:hidden">
              <span class="text-[0.6875rem] text-subtle">Here now</span
              ><AvatarStack :ids="onlineIds" :members="board.members" :max="4" :size="22" />
            </div>
            <AvatarStack
              v-else
              :ids="board.members.map((m) => m.user_id)"
              :members="board.members"
              :max="4"
              :size="22"
              class="max-lg:hidden"
            />
            <UiButton as-child variant="ghost" size="sm" class="max-sm:hidden"
              ><NuxtLink
                :to="
                  board.project.visibility === 'restricted'
                    ? `/p/${projectId}/settings`
                    : '/settings/workspace?tab=members'
                "
                ><UserPlus />Share</NuxtLink
              ></UiButton
            >
            <UiButton v-if="repositories.length === 1" as-child variant="ghost" size="icon" class="max-sm:hidden"
              ><a
                :href="repositories[0]!.href"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`Open ${repositories[0]!.label} on GitHub`"
                :title="repositories[0]!.label"
                ><Github /></a
            ></UiButton>
            <ActionMenu v-else-if="repositories.length" :items="repositoryMenu" align="end"
              ><UiButton variant="ghost" size="icon" class="max-sm:hidden" aria-label="GitHub repositories"
                ><Github /></UiButton
            ></ActionMenu>
            <ActionMenu :items="menu" align="end"
              ><UiButton variant="ghost" size="icon" aria-label="Project actions"><Ellipsis /></UiButton
            ></ActionMenu>
            <UiButton v-if="board.can_edit" variant="primary" size="sm" @click="ui.composer = {}"
              ><Plus /><span class="max-sm:sr-only">New task</span></UiButton
            >
          </template>
        </template>
        <template v-if="board" #toolbar><ProjectToolbar /></template>
      </PageHeader>

      <ErrorState v-if="query.error.value && !board" :error="query.error.value" @retry="query.refetch()">
        <UiButton as-child variant="primary"><NuxtLink to="/projects">Go to your projects</NuxtLink></UiButton>
      </ErrorState>
      <div v-else-if="!board" class="flex gap-3 p-4" role="status" aria-label="Loading project">
        <div v-for="n in 4" :key="n" class="flex w-68 shrink-0 flex-col gap-2">
          <UiSkeleton class="h-6" /><UiSkeleton class="h-20" /><UiSkeleton class="h-20" />
        </div>
      </div>
      <div v-else class="min-h-0 flex-1"><NuxtPage /></div>
    </div>
    <LazyTaskPanel v-if="board && taskId" :key="taskId" :task-id="taskId" />
    <LazyTaskComposer v-if="board && composerUsed" />
    <LazySaveTemplateDialog v-if="board && ui.templateSource" />
    <LazyCsvImportDialog v-if="board && importUsed" v-model:open="importing" />
  </div>
</template>
