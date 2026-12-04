<script setup lang="ts">
import { Pencil, Trash2 } from '@lucide/vue'
import type { Role } from '#shared/constants'
import type { ProjectTemplate } from '#shared/types/templates'
import { t } from '#shared/utils/i18n'
import { isAdmin } from '#shared/utils/permissions'
import { templateContents } from '#shared/utils/templates'
import { useProjectTemplates, useTemplateActions } from '~/features/templates/queries'

/** The workspace's project templates, on its settings page. Nothing is shown until the database holds them. */
const props = defineProps<{ workspaceId: string; role: Role; archived: boolean }>()
const { query, missing } = useProjectTemplates(computed(() => props.workspaceId))
const actions = useTemplateActions()
const userId = useUserId()
const { confirm } = useConfirm()
const list = computed(() => query.data.value ?? [])
// Mirrors the database rule: admins change any template, a member only their own.
const canChange = (item: ProjectTemplate) =>
  !props.archived && (isAdmin(props.role) || (props.role === 'member' && item.created_by === userId.value))

const editing = ref<{ id: string; name: string; description: string } | null>(null)
const error = ref('')
function edit(item: ProjectTemplate) {
  error.value = ''
  editing.value = { id: item.id, name: item.name, description: item.description }
}
async function save() {
  const value = editing.value
  if (!value || actions.update.isPending.value) return
  const name = value.name.trim()
  error.value = name ? '' : t('Name the template.')
  if (!name) return
  try {
    await actions.update.mutateAsync({ id: value.id, name, description: value.description.trim() })
    editing.value = null
  } catch {
    // The toast explains; the dialog stays open.
  }
}
async function remove(item: ProjectTemplate) {
  if (
    await confirm({
      title: t('Delete the template “{name}”?', { name: item.name }),
      description: t('Projects already created from it are not affected.'),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    actions.remove.mutate(item.id)
}
</script>

<template>
  <section v-if="!missing" aria-labelledby="templates-heading">
    <h2 id="templates-heading" class="font-semibold">{{ t('Project templates') }}</h2>
    <p class="text-xs text-muted">
      {{ t('Save one from a project’s settings, then choose it when creating a project.') }}
    </p>
    <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
    <UiSkeleton v-else-if="!query.data.value" class="mt-2 h-10" />
    <p v-else-if="!list.length" class="mt-2 text-xs text-subtle">{{ t('No templates yet.') }}</p>
    <ul v-else class="mt-2 divide-y">
      <li v-for="item in list" :key="item.id" class="flex items-start gap-2 py-2">
        <EntityIcon :icon="item.defaults.icon" :color="item.defaults.color" :size="28" />
        <div class="min-w-0 flex-1">
          <p class="truncate font-medium">{{ item.name }}</p>
          <p v-if="item.description" class="text-xs break-words text-muted">{{ item.description }}</p>
          <p class="text-[0.6875rem] text-subtle">{{ templateContents(item) }}</p>
        </div>
        <template v-if="canChange(item)">
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Edit {name}', { name: item.name })"
            @click="edit(item)"
            ><Pencil
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Delete {name}', { name: item.name })"
            @click="remove(item)"
            ><Trash2
          /></UiButton>
        </template>
      </li>
    </ul>
    <UiDialog v-if="editing" :open="true" :title="t('Edit template')" @update:open="editing = null">
      <form id="edit-template" class="flex flex-col gap-3" @submit.prevent="save">
        <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="error">
          <UiInput :id="id" v-model="editing.name" maxlength="80" :aria-invalid="invalid" />
        </UiField>
        <UiField v-slot="{ id }" :label="t('Description')">
          <UiTextarea :id="id" v-model="editing.description" maxlength="500" rows="2" />
        </UiField>
      </form>
      <template #footer>
        <UiButton variant="ghost" @click="editing = null">{{ t('Cancel') }}</UiButton>
        <UiButton type="submit" form="edit-template" variant="primary" :loading="actions.update.isPending.value">{{
          t('Save')
        }}</UiButton>
      </template>
    </UiDialog>
  </section>
</template>
