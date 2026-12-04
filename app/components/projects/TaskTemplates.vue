<script setup lang="ts">
import { Archive, ArchiveRestore, Copy, Ellipsis, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { TaskTemplate } from '#shared/types/models'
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
const writable = (t: TaskTemplate) => (t.project_id ? board.value.can_edit : admin.value)

/** A copy stays where the original is, or lands in this project when the original is not yours to change. */
function duplicate(t: TaskTemplate) {
  actions.create.mutate({
    project_id: writable(t) ? t.project_id : projectId.value,
    name: `${t.name.slice(0, 73)} (copy)`,
    title: t.title,
    description: t.description,
    description_text: t.description_text,
    priority: t.priority,
    type: t.type,
    estimate_hours: t.estimate_hours,
    story_points: t.story_points,
    label_names: t.label_names,
    label_colors: t.label_colors,
    checklist: t.checklist,
    subtasks: t.subtasks,
    ...(t.milestone_name && { milestone_name: t.milestone_name }),
  })
}
async function remove(t: TaskTemplate) {
  if (
    await confirm({
      title: `Delete template “${t.name}”?`,
      description: 'Tasks already created from it are not affected.',
      confirmLabel: 'Delete',
      destructive: true,
    })
  )
    actions.remove.mutate(t.id)
}

function menu(t: TaskTemplate): MenuItem[] {
  const copy: MenuItem = {
    label: writable(t) ? 'Duplicate' : 'Copy to this project',
    icon: Copy,
    onSelect: () => duplicate(t),
  }
  if (!writable(t)) return [copy]
  return [
    copy,
    {
      label: t.archived_at ? 'Restore' : 'Archive',
      icon: t.archived_at ? ArchiveRestore : Archive,
      onSelect: () => actions.update.mutate({ id: t.id, archived_at: t.archived_at ? null : new Date().toISOString() }),
    },
    ...(t.archived_at ? [{ label: 'Delete', icon: Trash2, danger: true, onSelect: () => void remove(t) }] : []),
  ]
}
</script>

<template>
  <section v-if="!templates.missing.value" aria-labelledby="templates-heading">
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <h2 id="templates-heading" class="font-semibold">Task templates</h2>
        <p class="mt-0.5 text-xs text-muted">
          Reusable starting points for new tasks. You can also save any task as a template from its menu.
        </p>
      </div>
      <UiButton v-if="board.can_edit" size="sm" @click="editing = { template: null }"><Plus />New template</UiButton>
    </div>
    <p v-if="templates.query.error.value" class="mt-2 text-xs text-destructive" role="alert">
      Templates could not be loaded.
      <button type="button" class="underline" @click="templates.query.refetch()">Retry</button>
    </p>
    <UiSkeleton v-else-if="templates.query.isPending.value" class="mt-2 h-12" />
    <template v-else>
      <ul class="mt-2">
        <li v-for="t in shown" :key="t.id" class="flex items-center gap-2 border-t py-2">
          <div class="min-w-0 flex-1" :class="t.archived_at && 'text-muted'">
            <p class="truncate">
              {{ t.name }}
              <span class="ml-1 text-xs text-subtle"
                >{{ t.project_id ? 'This project' : 'Workspace' }}{{ t.archived_at ? ' · Archived' : '' }}</span
              >
            </p>
            <p class="truncate text-xs text-subtle">
              {{ t.title }}<template v-if="describeTemplate(t)"> · {{ describeTemplate(t) }}</template>
            </p>
          </div>
          <UiButton
            v-if="writable(t)"
            variant="ghost"
            size="icon-sm"
            :aria-label="`Edit template ${t.name}`"
            @click="editing = { template: t }"
            ><Pencil
          /></UiButton>
          <ActionMenu v-if="board.can_edit" :items="menu(t)" align="end"
            ><UiButton variant="ghost" size="icon-sm" :aria-label="`Actions for template ${t.name}`"
              ><Ellipsis /></UiButton
          ></ActionMenu>
        </li>
      </ul>
      <p v-if="!shown.length" class="text-xs text-subtle">No templates yet.</p>
      <button
        v-if="archivedCount"
        type="button"
        class="mt-1 text-xs text-primary hover:underline"
        :aria-pressed="showArchived"
        @click="showArchived = !showArchived"
      >
        {{ showArchived ? 'Hide archived' : `Show archived (${archivedCount})` }}
      </button>
    </template>
    <LazyTaskTemplateDialog v-if="editing" :template="editing.template" :admin="admin" @close="editing = null" />
  </section>
</template>
