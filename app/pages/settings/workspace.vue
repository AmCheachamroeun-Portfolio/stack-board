<script setup lang="ts">
import { Archive, ArchiveRestore, ImageUp, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import type { Visibility } from '#shared/constants'
import { fieldErrors, workspaceSchema } from '#shared/schemas'
import type { z } from 'zod'
import { t } from '#shared/utils/i18n'
import { isAdmin } from '#shared/utils/permissions'
import { useWorkspace, useWorkspaceActions } from '~/features/workspaces/queries'

useHead({ title: () => t('Workspace settings') })
const route = useRoute()
const router = useRouter()
const { workspace } = useWorkspace()
const actions = useWorkspaceActions()
const upload = useImageUpload()
const { confirm } = useConfirm()
const admin = computed(() => isAdmin(workspace.value?.role))
const sections = computed(() => [
  { value: 'general', label: t('General') },
  { value: 'members', label: t('Members') },
  ...(admin.value ? [{ value: 'audit', label: t('Audit log') }] : []),
])
const tab = computed(() => sections.value.find((item) => item.value === route.query.tab)?.value ?? 'general')

type Form = z.input<typeof workspaceSchema> & { visibility: Visibility }
const blank = (): Form => ({
  name: workspace.value?.name ?? '',
  icon: (workspace.value?.icon ?? 'layers') as Form['icon'],
  color: (workspace.value?.color ?? 'viridian') as Form['color'],
  visibility: workspace.value?.default_project_visibility ?? 'workspace',
})
const form = ref<Form>(blank())
const errors = ref<Record<string, string>>({})
watch(
  () => [workspace.value?.id, workspace.value?.updated_at],
  () => {
    form.value = blank()
    errors.value = {}
  },
)
const dirty = computed(() => JSON.stringify(form.value) !== JSON.stringify(blank()))

async function save() {
  const parsed = workspaceSchema.safeParse(form.value)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  await actions.update.mutateAsync({
    id: workspace.value!.id,
    patch: { ...parsed.data, default_project_visibility: form.value.visibility },
  })
  toast.success(t('Workspace saved'))
}

const uploading = ref(false)
async function chooseLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || !workspace.value) return
  uploading.value = true
  try {
    const old = workspace.value.logo_path
    const result = await upload(file, `workspaces/${workspace.value.id}`)
    await actions.update.mutateAsync({ id: workspace.value.id, patch: { logo_path: result.path } })
    await result.removeOld(old)
  } catch (error) {
    toast.error(toMessage(error, t('The logo could not be uploaded.')))
  } finally {
    uploading.value = false
  }
}
async function removeLogo() {
  await actions.update.mutateAsync({ id: workspace.value!.id, patch: { logo_path: null } })
}
async function destroy() {
  const target = workspace.value!
  if (
    !(await confirm({
      title: t('Delete {name}?', { name: target.name }),
      description: t('Every project, task, comment and file in it is permanently removed. This cannot be undone.'),
      confirmLabel: t('Delete workspace'),
      destructive: true,
      requireText: target.name,
    }))
  )
    return
  await actions.remove.mutateAsync(target.id)
  window.location.assign('/')
}
async function archive() {
  const target = workspace.value!
  if (
    !target.archived_at &&
    !(await confirm({
      title: t('Archive {name}?', { name: target.name }),
      description: t('It becomes read only for everyone until you restore it.'),
      confirmLabel: t('Archive'),
    }))
  )
    return
  await actions.setArchived.mutateAsync({ id: target.id, archived: !target.archived_at })
}
const card = 'rounded-xl bg-surface p-4 shadow-card'
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('Workspace settings') }}</h1>
      <span class="truncate text-xs text-subtle">{{ workspace?.name }}</span>
      <template #toolbar>
        <div class="flex px-3 pb-2 sm:px-4">
          <div
            class="flex max-w-full overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
            role="group"
            :aria-label="t('Section')"
          >
            <button
              v-for="section in sections"
              :key="section.value"
              type="button"
              class="rounded-md px-2.5 py-1 text-xs font-medium text-muted capitalize aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
              :aria-pressed="tab === section.value"
              @click="router.replace({ query: section.value === 'general' ? {} : { tab: section.value } })"
            >
              {{ section.label }}
            </button>
          </div>
        </div>
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <UiSkeleton v-if="!workspace" class="mx-auto h-64 max-w-2xl" />
      <div v-else class="mx-auto max-w-2xl pb-8">
        <p v-if="workspace.archived_at" class="mb-3 text-xs text-warning" role="status">
          {{ t('This workspace is archived and read only.') }}
        </p>
        <MembersSection v-if="tab === 'members'" :key="workspace.id" :workspace="workspace" />
        <WorkspaceAuditLog v-else-if="tab === 'audit' && admin" :key="workspace.id" :workspace-id="workspace.id" />
        <div v-else class="flex flex-col gap-3">
          <p v-if="!admin" class="text-xs text-muted">
            {{ t('Only owners and admins can change workspace settings.') }}
          </p>
          <form :class="card" class="flex flex-col gap-3" @submit.prevent="save">
            <fieldset :disabled="!admin" class="flex flex-col gap-3">
              <div class="flex items-center gap-3">
                <EntityIcon :icon="form.icon" :color="form.color" :logo-path="workspace.logo_path" :size="44" />
                <template v-if="admin">
                  <label
                    class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md bg-surface px-2.5 text-xs font-medium shadow-card focus-within:ring-2 focus-within:ring-ring hover:shadow-raised"
                  >
                    <ImageUp class="size-3.5" />{{ uploading ? t('Uploading…') : t('Upload logo') }}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      class="sr-only"
                      :disabled="uploading"
                      @change="chooseLogo"
                    />
                  </label>
                  <UiButton v-if="workspace.logo_path" variant="ghost" size="sm" @click="removeLogo">{{
                    t('Remove logo')
                  }}</UiButton>
                </template>
              </div>
              <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="errors.name"
                ><UiInput :id="id" v-model="form.name" maxlength="60" :aria-invalid="invalid"
              /></UiField>
              <div>
                <p class="mb-1 text-xs font-medium text-muted">{{ t('Colour') }}</p>
                <ColorPicker v-model="form.color" />
              </div>
              <div>
                <p class="mb-1 text-xs font-medium text-muted">{{ t('Icon (shown without a logo)') }}</p>
                <IconPicker v-model="form.icon" :color="form.color" />
              </div>
              <UiField v-slot="{ id }" :label="t('New projects are visible to')"
                ><UiSelect :id="id" v-model="form.visibility" class="max-w-64"
                  ><option value="workspace">{{ t('Whole workspace') }}</option>
                  <option value="restricted">{{ t('Restricted to chosen members') }}</option></UiSelect
                ></UiField
              >
            </fieldset>
            <div v-if="admin" class="flex justify-end gap-2">
              <UiButton variant="ghost" :disabled="!dirty" @click="form = blank()">{{ t('Reset') }}</UiButton><UiButton
                type="submit"
                variant="primary"
                :disabled="!dirty"
                :loading="actions.update.isPending.value"
                >{{ t('Save changes') }}</UiButton
              >
            </div>
          </form>
          <ProjectTemplateList
            :key="workspace.id"
            :class="card"
            :workspace-id="workspace.id"
            :role="workspace.role"
            :archived="!!workspace.archived_at"
          />
          <WorkspaceExport v-if="admin" :key="`export:${workspace.id}`" :class="card" :workspace-id="workspace.id" />
          <section v-if="workspace.role === 'owner'" :class="card" class="flex flex-wrap items-center gap-2">
            <div class="mr-auto">
              <h2 class="font-semibold">{{ t('Archive or delete') }}</h2>
              <p class="text-xs text-muted">
                {{
                  workspace.is_personal
                    ? t('Your personal workspace cannot be archived or deleted.')
                    : t('To leave without deleting it, transfer ownership from Members first.')
                }}
              </p>
            </div>
            <template v-if="!workspace.is_personal">
              <UiButton :loading="actions.setArchived.isPending.value" @click="archive"
                ><component :is="workspace.archived_at ? ArchiveRestore : Archive" />{{
                  workspace.archived_at ? t('Restore') : t('Archive')
                }}</UiButton
              >
              <UiButton variant="destructive" :loading="actions.remove.isPending.value" @click="destroy"
                ><Trash2 />{{ t('Delete') }}</UiButton
              >
            </template>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>
