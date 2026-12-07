<script setup lang="ts">
import { Archive, ArchiveRestore, Copy, LayoutTemplate, Trash2 } from '@lucide/vue'
import { useMutation } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { z } from 'zod'
import { COLORS, ROLE_LABELS, type Visibility } from '#shared/constants'
import { fieldErrors, projectSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { suggestProjectKey } from '#shared/utils/tasks'
import { useProjectActions } from '~/features/projects/queries'
import { useProjectContext } from '~/features/projects/context'
import { useProjectTemplates } from '~/features/templates/queries'
import { useBoardCache } from '~/features/tasks/board'
import { useMembers } from '~/features/workspaces/queries'

const { projectId, board } = useProjectContext()
const actions = useProjectActions()
const db = useDb()
const { invalidate } = useBoardCache()
const { confirm } = useConfirm()
const project = computed(() => board.value.project)
const locked = computed(() => !board.value.can_manage)

type Form = z.input<typeof projectSchema>
const fromProject = (): Form => ({
  name: project.value.name,
  key: project.value.key,
  description: project.value.description,
  icon: project.value.icon as Form['icon'],
  color: project.value.color as Form['color'],
  visibility: project.value.visibility as Visibility,
  startDate: project.value.start_date,
  dueDate: project.value.due_date,
  sprints: project.value.sprints_enabled,
})
const form = ref<Form>(fromProject())
const errors = ref<Record<string, string>>({})
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(fromProject()))
watch(
  () => project.value.updated_at,
  () => {
    form.value = fromProject()
  },
)
async function save() {
  const parsed = projectSchema.safeParse(form.value)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  const v = parsed.data
  await actions.update.mutateAsync({
    id: projectId.value,
    patch: {
      name: v.name,
      description: v.description,
      icon: v.icon,
      color: v.color,
      visibility: v.visibility,
      start_date: v.startDate,
      due_date: v.dueDate,
      sprints_enabled: v.sprints,
    },
  })
  toast.success(t('Project saved'))
}
onBeforeRouteLeave(
  async () =>
    !dirty.value ||
    locked.value ||
    confirm({
      title: t('Discard unsaved changes?'),
      description: t('Your project settings have not been saved.'),
      confirmLabel: t('Discard'),
      destructive: true,
    }),
)

const templates = useProjectTemplates(computed(() => project.value.workspace_id))
const templatesReady = computed(() => !!templates.query.data.value)
const savingTemplate = ref(false)

const workspaceMembers = useMembers(computed(() => project.value.workspace_id))
const explicit = computed(() => new Set(board.value.members.filter((m) => m.explicit).map((m) => m.user_id)))

const labelChange = useMutation({
  mutationFn: async (v: { id: string; name?: string; color?: string; remove?: boolean }) => {
    if (v.remove) await affected(db.from('labels').delete().eq('id', v.id).select('id'))
    else await affected(db.from('labels').update({ name: v.name, color: v.color }).eq('id', v.id).select('id'))
  },
  onSettled: () => invalidate(projectId.value),
})
async function removeLabel(id: string, name: string) {
  if (
    await confirm({
      title: t('Delete label “{name}”?', { name }),
      description: t('It is removed from every task.'),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    labelChange.mutate({ id, remove: true })
}

const copy = ref<{ name: string; key: string } | null>(null)
const copyError = ref('')
async function duplicate() {
  const value = copy.value!
  const key = value.key.trim().toUpperCase()
  if (!/^[A-Z][A-Z0-9]{1,7}$/.test(key) || !value.name.trim())
    return void (copyError.value = t('Enter a name and a key of 2–8 letters or digits'))
  const id = await actions.duplicate.mutateAsync({ id: projectId.value, name: value.name.trim(), key })
  copy.value = null
  toast.success(t('Project duplicated'))
  await navigateTo(`/p/${id}`)
}
async function destroy() {
  const ok = await confirm({
    title: t('Delete {name}?', { name: project.value.name }),
    description: t('All tasks, comments and attachments are permanently removed. This cannot be undone.'),
    confirmLabel: t('Delete project'),
    destructive: true,
    requireText: project.value.key,
  })
  if (!ok) return
  const id = projectId.value
  form.value = fromProject()
  await navigateTo('/projects')
  await actions.remove.mutateAsync(id)
  toast.success(t('Project deleted'))
}
const startCopy = () => {
  copyError.value = ''
  copy.value = {
    name: t('{name} copy', { name: project.value.name }),
    key: suggestProjectKey(`${project.value.name} copy`),
  }
}
const card = 'rounded-xl bg-surface p-4 shadow-card'
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-4">
    <div class="mx-auto flex max-w-2xl flex-col gap-3 pb-8">
      <p v-if="locked" class="text-xs text-muted">
        {{ t('Only workspace admins and the project owner can change these settings.') }}
      </p>
      <form :class="card" class="flex flex-col gap-3" @submit.prevent="save">
        <h2 class="font-semibold">{{ t('General') }}</h2>
        <fieldset :disabled="locked" class="flex flex-col gap-3">
          <ProjectFields v-model="form" :errors="errors" lock-key />
        </fieldset>
        <UiField v-slot="{ id }" :label="t('Owner')">
          <UiSelect
            :id="id"
            :model-value="project.owner_id ?? ''"
            :disabled="locked"
            @update:model-value="actions.update.mutate({ id: projectId, patch: { owner_id: String($event) } })"
            ><option v-for="m in board.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option></UiSelect
          >
        </UiField>
        <div v-if="!locked" class="flex justify-end gap-2">
          <UiButton variant="ghost" :disabled="!dirty" @click="form = fromProject()">{{
            t('Reset')
          }}</UiButton><UiButton
            type="submit"
            variant="primary"
            :disabled="!dirty"
            :loading="actions.update.isPending.value"
            >{{ t('Save changes') }}</UiButton
          >
        </div>
      </form>

      <ArchivedTasks :class="card" />

      <section :class="card">
        <h2 class="font-semibold">{{ t('Access') }}</h2>
        <p class="mt-0.5 text-xs text-muted">
          {{
            project.visibility === 'restricted'
              ? t(
                  'Restricted: only workspace admins, the owner and the people switched on below can open this project.',
                )
              : t('Everyone in the workspace can open this project. Viewers have read-only access.')
          }}
        </p>
        <ul v-if="project.visibility === 'restricted'" class="mt-2">
          <li
            v-for="m in workspaceMembers.data.value ?? []"
            :key="m.user_id"
            class="flex items-center gap-2 border-t py-2"
          >
            <UserAvatar :name="m.full_name" :path="m.avatar_path" :size="24" />
            <span class="min-w-0 flex-1 truncate"
              >{{ m.full_name }} <span class="text-xs text-subtle">{{ t(ROLE_LABELS[m.role]) }}</span></span
            >
            <span
              v-if="m.role === 'owner' || m.role === 'admin' || m.user_id === project.owner_id"
              class="text-xs text-subtle"
              >{{ t('Always has access') }}</span
            >
            <UiSwitch
              v-else
              :model-value="explicit.has(m.user_id)"
              :disabled="locked || actions.setMember.isPending.value"
              :label="t('Access for {name}', { name: m.full_name })"
              @update:model-value="
                actions.setMember.mutate({
                  projectId,
                  workspaceId: project.workspace_id,
                  userId: m.user_id,
                  member: $event === true,
                })
              "
            />
          </li>
        </ul>
        <UiButton as-child variant="link" size="sm" class="mt-1 px-0"
          ><NuxtLink to="/settings/workspace?tab=members">{{ t('Invite people to the workspace') }}</NuxtLink></UiButton
        >
      </section>

      <section :class="card">
        <h2 class="font-semibold">{{ t('Labels') }}</h2>
        <p v-if="!board.labels.length" class="mt-0.5 text-xs text-muted">{{ t('Create labels from any task.') }}</p>
        <ul class="mt-2">
          <li v-for="label in board.labels" :key="label.id" class="flex items-center gap-2 py-1">
            <span class="size-2.5 rounded-full" :style="{ background: colorVar(label.color) }" />
            <UiInput
              :model-value="label.name"
              class="h-7 max-w-56"
              maxlength="32"
              :disabled="!board.can_edit"
              :aria-label="t('Name of label {name}', { name: label.name })"
              @change="
                ($event.target as HTMLInputElement).value.trim() &&
                labelChange.mutate({ id: label.id, name: ($event.target as HTMLInputElement).value.trim() })
              "
            />
            <UiSelect
              :model-value="label.color"
              class="w-28"
              :disabled="!board.can_edit"
              :aria-label="t('Colour of label {name}', { name: label.name })"
              @update:model-value="labelChange.mutate({ id: label.id, color: String($event) })"
              ><option v-for="c in COLORS" :key="c" :value="c">{{ c }}</option></UiSelect
            >
            <UiButton
              v-if="board.can_edit"
              variant="ghost"
              size="icon-sm"
              class="ml-auto"
              :aria-label="t('Delete label {name}', { name: label.name })"
              @click="removeLabel(label.id, label.name)"
              ><Trash2
            /></UiButton>
          </li>
        </ul>
      </section>

      <CustomFieldSettings :class="card" />

      <AutomationRules :class="card" />

      <TaskTemplates :class="card" />

      <ProjectRepositories :class="card" />

      <section :class="card" class="flex flex-wrap items-center gap-2">
        <h2 class="mr-auto font-semibold">{{ t('Project actions') }}</h2>
        <UiButton v-if="board.can_edit" @click="startCopy"><Copy />{{ t('Duplicate') }}</UiButton>
        <UiButton v-if="board.can_manage && templatesReady" @click="savingTemplate = true"
          ><LayoutTemplate />{{ t('Save as project template') }}</UiButton
        >
        <template v-if="board.can_manage">
          <UiButton
            :loading="actions.update.isPending.value"
            @click="
              actions.update.mutate({
                id: projectId,
                patch: { archived_at: project.archived_at ? null : new Date().toISOString() },
              })
            "
            ><component :is="project.archived_at ? ArchiveRestore : Archive" />{{
              project.archived_at ? t('Restore') : t('Archive')
            }}</UiButton
          >
          <UiButton variant="destructive" @click="destroy"><Trash2 />{{ t('Delete') }}</UiButton>
        </template>
        <span v-if="!board.can_edit && !board.can_manage" class="text-xs text-subtle">{{
          t('None available with your access.')
        }}</span>
      </section>
    </div>

    <UiDialog
      :open="!!copy"
      :title="t('Duplicate project')"
      :description="t('Copies columns, labels and tasks. Comments, attachments and history stay with the original.')"
      @update:open="copy = null"
    >
      <form v-if="copy" id="copy-form" class="flex flex-col gap-3" @submit.prevent="duplicate">
        <UiField v-slot="{ id }" :label="t('Name')" :error="copyError"
          ><UiInput :id="id" v-model="copy.name" maxlength="80"
        /></UiField>
        <UiField v-slot="{ id }" :label="t('Key')"
          ><UiInput :id="id" v-model="copy.key" maxlength="8" class="uppercase"
        /></UiField>
      </form>
      <template #footer
        ><UiButton variant="ghost" @click="copy = null">{{ t('Cancel') }}</UiButton
        ><UiButton type="submit" form="copy-form" variant="primary" :loading="actions.duplicate.isPending.value">{{
          t('Duplicate')
        }}</UiButton></template
      >
    </UiDialog>
    <SaveProjectTemplateDialog
      v-if="savingTemplate"
      :project-id="projectId"
      :project-name="project.name"
      @close="savingTemplate = false"
    />
  </div>
</template>
