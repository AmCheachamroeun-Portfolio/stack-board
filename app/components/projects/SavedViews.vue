<script setup lang="ts">
import { Bookmark, Plus, Trash2 } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import type { ViewSettings } from '#shared/utils/views'
import { useProjectContext } from '~/features/projects/context'
import { useSavedViews } from '~/features/projects/views'
import type { MenuItem } from '~/utils/menu'

const { projectId } = useProjectContext()
const ui = useUiStore()
const opened = ref(false)
const { query, save, remove } = useSavedViews(projectId, opened)
const current = computed<ViewSettings>(() => {
  const { filters, sort, group } = ui.view(projectId.value)
  return { filters, sort, group }
})
function apply(settings: ViewSettings) {
  // A JSON copy: the cached value is a reactive proxy, which structuredClone refuses.
  Object.assign(ui.view(projectId.value), JSON.parse(JSON.stringify(settings)))
}
const name = ref<string | null>(null)
async function submit() {
  const value = name.value?.trim()
  if (!value) return
  await save.mutateAsync({ name: value, settings: current.value })
  name.value = null
}

const items = computed<MenuItem[]>(() => {
  const views = query.data.value ?? []
  const status = query.error.value ? t('Saved views are unavailable') : query.isLoading.value ? t('Loading…') : ''
  return [
    ...(status ? [{ label: status, disabled: true }] : []),
    ...views.map((view) => ({
      label: view.name,
      checked: JSON.stringify(view.settings) === JSON.stringify(current.value),
      onSelect: () => apply(view.settings),
    })),
    ...(views.length || status ? [{ separator: true }] : []),
    {
      label: t('Save current view…'),
      icon: Plus,
      disabled: !!query.error.value,
      onSelect: () => {
        name.value = ''
      },
    },
    ...(views.length
      ? [
          {
            label: t('Delete a view'),
            icon: Trash2,
            children: views.map((view) => ({ label: view.name, danger: true, onSelect: () => remove.mutate(view.id) })),
          },
        ]
      : []),
  ]
})
</script>

<template>
  <ActionMenu :items="items" align="end" @open="opened ||= $event">
    <UiButton variant="ghost" size="sm" :aria-label="t('Saved views')"
      ><Bookmark /><span class="max-sm:sr-only">{{ t('Views') }}</span></UiButton
    >
  </ActionMenu>
  <UiDialog
    :open="name !== null"
    :title="t('Save view')"
    :description="t('Stores the current filters, sorting and grouping for you in this project.')"
    @update:open="name = null"
  >
    <form id="save-view" @submit.prevent="submit">
      <UiInput v-if="name !== null" v-model="name" autofocus maxlength="40" :aria-label="t('View name')" />
    </form>
    <template #footer
      ><UiButton type="submit" form="save-view" variant="primary" :loading="save.isPending.value"
        >{{ t('Save view') }}</UiButton
      ></template
    >
  </UiDialog>
</template>
