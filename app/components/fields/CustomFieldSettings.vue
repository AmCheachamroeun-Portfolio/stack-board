<script setup lang="ts">
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from '@lucide/vue'
import type { CustomField } from '#shared/types/fields'
import { kindLabel, MAX_FIELDS } from '#shared/utils/fields'
import { t, tp } from '#shared/utils/i18n'
import { useFieldActions, useProjectFields } from '~/features/fields/queries'
import { useProjectContext } from '~/features/projects/context'

const { projectId, board, fields } = useProjectContext()
const { query, missing } = useProjectFields(projectId)
const actions = useFieldActions(projectId)
const { confirm } = useConfirm()
const list = computed(() => fields.value.fields)
const locked = computed(() => !board.value.can_manage || !board.value.can_edit)
/** Undefined while closed; null for a new field. */
const editing = ref<CustomField | null>()

function move(index: number, by: -1 | 1) {
  const ids = list.value.map((f) => f.id)
  const [id] = ids.splice(index, 1)
  ids.splice(index + by, 0, id!)
  actions.reorder.mutate(ids)
}
const filled = (id: string) => Object.values(fields.value.values).filter((v) => v[id] !== undefined).length
async function remove(field: CustomField) {
  const count = filled(field.id)
  if (
    await confirm({
      title: t('Delete field “{name}”?', { name: field.name }),
      description: count
        ? tp(count, 'Its value on {count} task is removed too.', 'Its values on {count} tasks are removed too.')
        : t('No open task has a value for it.'),
      confirmLabel: t('Delete field'),
      destructive: true,
    })
  )
    actions.remove.mutate(field.id)
}
</script>

<template>
  <section v-if="!missing" aria-labelledby="custom-fields-heading">
    <div class="flex flex-wrap items-center gap-2">
      <h2 id="custom-fields-heading" class="mr-auto font-semibold">{{ t('Custom fields') }}</h2>
      <UiButton
        v-if="!locked"
        size="sm"
        :disabled="!query.data.value || list.length >= MAX_FIELDS"
        @click="editing = null"
        ><Plus />{{ t('New field') }}</UiButton
      >
    </div>
    <p class="mt-0.5 text-xs text-muted">{{ t('Extra details every task of this project can carry.') }}</p>
    <p v-if="query.error.value && !query.data.value" class="mt-2 text-xs text-destructive" role="alert">
      {{ t('Custom fields could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="!query.data.value" class="mt-2 h-8" />
    <p v-else-if="!list.length" class="mt-2 text-xs text-subtle">{{ t('No custom fields yet.') }}</p>
    <ul v-else class="mt-2 divide-y">
      <li v-for="(field, index) in list" :key="field.id" class="flex flex-wrap items-center gap-2 py-1.5">
        <span class="min-w-0 flex-1">
          <span class="block truncate">{{ field.name }}</span>
          <span class="block text-[0.6875rem] text-subtle"
            >{{ kindLabel(field.kind)
            }}<template v-if="field.options.length"> · {{ field.options.map((o) => o.name).join(', ') }}</template
            ><template v-if="field.show_on_card"> · {{ t('On cards') }}</template></span
          >
        </span>
        <template v-if="!locked">
          <UiButton
            variant="ghost"
            size="icon-sm"
            :disabled="index === 0 || actions.reorder.isPending.value"
            :aria-label="t('Move {name} up', { name: field.name })"
            @click="move(index, -1)"
            ><ArrowUp
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :disabled="index === list.length - 1 || actions.reorder.isPending.value"
            :aria-label="t('Move {name} down', { name: field.name })"
            @click="move(index, 1)"
            ><ArrowDown
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Edit {name}', { name: field.name })"
            @click="editing = field"
            ><Pencil
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Delete {name}', { name: field.name })"
            @click="remove(field)"
            ><Trash2
          /></UiButton>
        </template>
      </li>
    </ul>
    <CustomFieldDialog v-if="editing !== undefined" :field="editing" @close="editing = undefined" />
  </section>
</template>
