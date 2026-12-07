<script setup lang="ts">
import { downloadCsv } from '~/utils/download'
import {
  Archive,
  ChevronRight,
  Download,
  Ellipsis,
  FileText,
  FolderOpen,
  Plus,
  Settings,
  SquarePen,
  Star,
  Target,
  Upload,
  UserPlus,
  WifiOff,
} from '@lucide/vue'
import type { Board } from '#shared/types/models'
import { exportTasks } from '#shared/utils/csv'
import { toast } from 'vue-sonner'
import { t } from '#shared/utils/i18n'
import { subtaskProgress } from '#shared/utils/tasks'
import { useProjectFields } from '~/features/fields/queries'
import { useProjectMuteMenu } from '~/features/notifications/projectMute'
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
// Access can be withdrawn, or the project deleted, while it is open. What was loaded then stops being shown.
// Only the template checks this, so that nothing watching the board sees it disappear underneath it.
const gone = computed(() => (query.error.value as { code?: string } | null)?.code === 'PGRST116')
const { fields, query: fieldQuery } = useProjectFields(projectId)
const visible = createVisibleTasks(projectId, board, fields)
const tasks = useTaskMutations(projectId)
const { online, status } = useProjectRealtime(projectId)
const subtasks = computed(() => subtaskProgress(board.value?.tasks ?? []))
provide(projectContextKey, { projectId, board: board as Ref<Board>, visible, fields, tasks, online, subtasks })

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
useHead({ title: () => board.value?.project.name ?? t('Project') })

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
async function exportCsv() {
  const project = board.value
  if (!project) return
  const { data, error } =
    fieldQuery.data.value && !fieldQuery.error.value
      ? { data: fieldQuery.data.value, error: null }
      : await fieldQuery.refetch()
  if (error && !isMissingFeature(error)) return void toast.error(toMessage(error))
  if (board.value?.project.id !== project.project.id || gone.value) return
  downloadCsv(`${project.project.key}-tasks.csv`, exportTasks(project, data))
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
const muteMenu = useProjectMuteMenu(
  projectId,
  computed(() => !!board.value && !gone.value),
)
const menu = computed<MenuItem[]>(() => [
  { label: t('Project goals'), icon: Target, onSelect: () => navigateTo(`/p/${projectId.value}/goals`) },
  { label: t('Project files'), icon: FolderOpen, onSelect: () => navigateTo(`/p/${projectId.value}/files`) },
  { label: t('Project notes'), icon: FileText, onSelect: () => navigateTo(`/p/${projectId.value}/notes`) },
  ...(board.value?.can_edit
    ? [{ label: t('Task request form'), icon: SquarePen, onSelect: () => navigateTo(`/p/${projectId.value}/requests`) }]
    : []),
  { label: t('Project settings'), icon: Settings, onSelect: () => void navigateTo(`/p/${projectId.value}/settings`) },
  ...repositoryMenu.value,
  ...muteMenu.value,
  {
    label: favorite.value ? t('Remove from favorites') : t('Add to favorites'),
    icon: Star,
    onSelect: () => actions.favorite.mutate({ id: projectId.value, value: !favorite.value }),
  },
  ...(board.value ? [{ label: t('Export tasks as CSV'), icon: Download, onSelect: exportCsv }] : []),
  ...(board.value?.can_edit
    ? [
        {
          label: t('Import tasks from CSV…'),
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
          label: board.value.project.archived_at ? t('Restore project') : t('Archive project'),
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
        <template v-if="board && !gone">
          <EntityIcon :icon="board.project.icon" :color="board.project.color" :size="20" />
          <h1 class="truncate text-[0.8125rem] font-semibold">{{ board.project.name }}</h1>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="favorite ? t('Remove from favorites') : t('Add to favorites')"
            :aria-pressed="favorite"
            @click="actions.favorite.mutate({ id: projectId, value: !favorite })"
            ><Star :class="favorite && 'fill-current text-(--c-amber)'"
          /></UiButton>
          <span v-if="board.project.archived_at" class="text-xs text-warning">{{ t('Archived · read only') }}</span>
          <span v-else-if="!board.can_edit" class="text-xs text-subtle">{{ t('View only') }}</span>
        </template>
        <template #actions>
          <span
            v-if="status === 'offline'"
            class="flex items-center gap-1 text-xs text-warning"
            role="status"
            :title="t('Live updates are paused. Reconnecting.')"
            ><WifiOff class="size-3.5" aria-hidden="true" /><span class="max-sm:sr-only">{{
              t('Reconnecting')
            }}</span></span
          >
          <template v-if="board && !gone">
            <div v-if="onlineIds.length" class="flex items-center gap-1.5 max-lg:hidden">
              <span class="text-[0.6875rem] text-subtle">{{ t('Here now') }}</span><AvatarStack
                :ids="onlineIds"
                :members="board.members"
                :max="4"
                :size="22"
              />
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
                ><UserPlus />{{ t('Share') }}</NuxtLink
              ></UiButton
            >
            <UiButton v-if="repositories.length === 1" as-child variant="ghost" size="icon" class="max-sm:hidden"
              ><a
                :href="repositories[0]!.href"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="t('Open {name} on GitHub', { name: repositories[0]!.label })"
                :title="repositories[0]!.label"
                ><Github /></a
            ></UiButton>
            <ActionMenu v-else-if="repositories.length" :items="repositoryMenu" align="end"
              ><UiButton variant="ghost" size="icon" class="max-sm:hidden" :aria-label="t('GitHub repositories')"
                ><Github /></UiButton
            ></ActionMenu>
            <ActionMenu :items="menu" align="end"
              ><UiButton variant="ghost" size="icon" :aria-label="t('Project actions')"><Ellipsis /></UiButton
            ></ActionMenu>
            <UiButton v-if="board.can_edit" variant="primary" size="sm" @click="ui.composer = {}"
              ><Plus /><span class="max-sm:sr-only">{{ t('New task') }}</span></UiButton
            >
          </template>
        </template>
        <template v-if="board && !gone" #toolbar><ProjectToolbar /></template>
      </PageHeader>

      <ErrorState v-if="query.error.value && (!board || gone)" :error="query.error.value" @retry="query.refetch()">
        <UiButton as-child variant="primary"
          ><NuxtLink to="/projects">{{ t('Go to your projects') }}</NuxtLink></UiButton
        >
      </ErrorState>
      <div v-else-if="!board" class="flex gap-3 p-4" role="status" :aria-label="t('Loading project')">
        <div v-for="n in 4" :key="n" class="flex w-68 shrink-0 flex-col gap-2">
          <UiSkeleton class="h-6" /><UiSkeleton class="h-20" /><UiSkeleton class="h-20" />
        </div>
      </div>
      <div v-else class="min-h-0 flex-1"><NuxtPage /></div>
    </div>
    <LazyTaskPanel v-if="board && !gone && taskId" :key="taskId" :task-id="taskId" />
    <LazyTaskComposer v-if="board && !gone && composerUsed" />
    <LazySaveTemplateDialog v-if="board && !gone && ui.templateSource" />
    <LazyMoveTasksDialog v-if="board?.can_edit && !gone && ui.moveSource" />
    <LazyCsvImportDialog v-if="board && !gone && importUsed" v-model:open="importing" />
  </div>
</template>
