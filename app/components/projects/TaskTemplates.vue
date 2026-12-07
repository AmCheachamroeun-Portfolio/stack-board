<script setup lang="ts">
import { Archive, ArchiveRestore, Copy, Ellipsis, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { TaskTemplate } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { isAdmin } from '#shared/utils/permissions'
import { describeTemplate } from '#shared/utils/templates'
import { useProjectContext } from '~/features/projects/context'
import { useTaskTemplates, useTemplateActions } from '~/features/tasks/templates'
import { useAppContext } from '~/features/workspaces/queries'
import type { MenuItem } from '~/utils/menu'

const { projectId, board } = useProjectContext()
const workspaceId = computed(() => board.value.project.workspace_id)
const templates = useTaskTemplates(projectId, workspaceId)
const actions = useTemplateActions(workspaceId)
const context = useAppContext()
const admin = computed(() => isAdmin(context.data.value?.workspaces.find((w) => w.id === workspaceId.value)?.role))
const { confirm } = useConfirm()

const showArchived = ref(false)
const archivedCount = computed(() => templates.all.value.length - templates.active.value.length)
const shown = computed(() => (showArchived.value ? templates.all.value : templates.active.value))
const editing = ref<{ template: TaskTemplate | null } | null>(null)
const writable = (template: TaskTemplate) => (template.project_id ? board.value.can_edit : admin.value)

/** A copy stays where the original is, or lands in this project when the original is not yours to change. */
function duplicate(template: TaskTemplate) {
  actions.create.mutate({
    project_id: writable(template) ? template.project_id : projectId.value,
    name: t('{name} (copy)', { name: template.name.slice(0, 73) }),
    title: template.title,
    description: template.description,
    description_text: template.description_text,
    priority: template.priority,
    type: template.type,
    estimate_hours: template.estimate_hours,
    story_points: template.story_points,
    label_names: template.label_names,
    label_colors: template.label_colors,
    checklist: template.checklist,
    subtasks: template.subtasks,
    ...(template.milestone_name && { milestone_name: template.milestone_name }),
  })
}
async function remove(template: TaskTemplate) {
  if (
    await confirm({
      title: t('Delete template “{name}”?', { name: template.name }),
      description: t('Tasks already created from it are not affected.'),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    actions.remove.mutate(template.id)
}

function menu(template: TaskTemplate): MenuItem[] {
  const copy: MenuItem = {
    label: writable(template) ? t('Duplicate') : t('Copy to this project'),
    icon: Copy,
    onSelect: () => duplicate(template),
  }
  if (!writable(template)) return [copy]
  return [
    copy,
    {
      label: template.archived_at ? t('Restore') : t('Archive'),
      icon: template.archived_at ? ArchiveRestore : Archive,
      onSelect: () =>
        actions.update.mutate({ id: template.id, archived_at: template.archived_at ? null : new Date().toISOString() }),
    },
    ...(template.archived_at
      ? [{ label: t('Delete'), icon: Trash2, danger: true, onSelect: () => void remove(template) }]
      : []),
  ]
}
</script>

<template>
  <section v-if="!templates.missing.value" aria-labelledby="templates-heading">
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <h2 id="templates-heading" class="font-semibold">{{ t('Task templates') }}</h2>
        <p class="mt-0.5 text-xs text-muted">
          {{ t('Reusable starting points for new tasks. You can also save any task as a template from its menu.') }}
        </p>
      </div>
      <UiButton v-if="board.can_edit" size="sm" @click="editing = { template: null }"
        ><Plus />{{ t('New template') }}</UiButton
      >
    </div>
    <p v-if="templates.query.error.value" class="mt-2 text-xs text-destructive" role="alert">
      {{ t('Templates could not be loaded.') }}
      <button type="button" class="underline" @click="templates.query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="templates.query.isPending.value" class="mt-2 h-12" />
    <template v-else>
      <ul class="mt-2">
        <li v-for="item in shown" :key="item.id" class="flex items-center gap-2 border-t py-2">
          <div class="min-w-0 flex-1" :class="item.archived_at && 'text-muted'">
            <p class="truncate">
              {{ item.name }}
              <span class="ml-1 text-xs text-subtle"
                >{{ item.project_id ? t('This project') : t('Workspace')
                }}{{ item.archived_at ? ` · ${t('Archived')}` : '' }}</span
              >
            </p>
            <p class="truncate text-xs text-subtle">
              {{ item.title }}<template v-if="describeTemplate(item)"> · {{ describeTemplate(item) }}</template>
            </p>
          </div>
          <UiButton
            v-if="writable(item)"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Edit template {name}', { name: item.name })"
            @click="editing = { template: item }"
            ><Pencil
          /></UiButton>
          <ActionMenu v-if="board.can_edit" :items="menu(item)" align="end"
            ><UiButton
              variant="ghost"
              size="icon-sm"
              :aria-label="t('Actions for template {name}', { name: item.name })"
              ><Ellipsis /></UiButton
          ></ActionMenu>
        </li>
      </ul>
      <p v-if="!shown.length" class="text-xs text-subtle">{{ t('No templates yet.') }}</p>
      <button
        v-if="archivedCount"
        type="button"
        class="mt-1 text-xs text-primary hover:underline"
        :aria-pressed="showArchived"
        @click="showArchived = !showArchived"
      >
        {{ showArchived ? t('Hide archived') : t('Show archived ({count})', { count: archivedCount }) }}
      </button>
    </template>
    <LazyTaskTemplateDialog v-if="editing" :template="editing.template" :admin="admin" @close="editing = null" />
  </section>
</template>
