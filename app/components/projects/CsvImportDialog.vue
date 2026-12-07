<script setup lang="ts">
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { Json } from '#shared/types/database.types'
import { MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, readImport, type ImportPreview } from '#shared/utils/csv'
import { t, tp } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'
import { useProjectContext } from '~/features/projects/context'
import { useBoardCache } from '~/features/tasks/board'

const open = defineModel<boolean>('open', { required: true })
const { projectId, board, fields } = useProjectContext()
const { invalidate } = useBoardCache()
const { announce, announceChange } = useProjectChannel()
const db = useDb()
const client = useQueryClient()
const preview = ref<ImportPreview | null>(null)
const fileName = ref('')
let read = 0
watch(open, () => {
  read++
  preview.value = null
  fileName.value = ''
})

async function choose(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  if (!file) return
  const current = ++read
  fileName.value = file.name
  preview.value = null
  try {
    const result =
      file.size > MAX_IMPORT_BYTES
        ? { rows: [], errors: [t('The file is larger than 512 KB.')], ignored: [] }
        : readImport(await file.text(), board.value, fields.value)
    if (current === read) preview.value = result
  } catch {
    if (current === read) preview.value = { rows: [], errors: [t('The CSV file could not be read.')], ignored: [] }
  }
}
const grouped = computed(() => !!preview.value?.rows.some((row) => row.milestone_id))
const withFields = computed(() => !!preview.value?.rows.some((row) => row.field_values))
const ready = computed(() => !!preview.value?.rows.length && !preview.value.errors.length)

const run = useMutation({
  mutationFn: (input: { project: string; rows: Json; milestones: boolean; fields: boolean }) =>
    unwrap(
      db.rpc('import_tasks', {
        p_project: input.project,
        p_rows: input.rows,
        // Explicitly use the extended signature when there are custom field values.
        p_with_milestones: input.fields ? input.milestones : input.milestones || undefined,
        p_with_fields: input.fields || undefined,
      }),
    ),
  onSuccess: async (count, input) => {
    announce(input.project)
    if (input.fields) announceChange(input.project, 'fields')
    await invalidate(input.project)
    if (input.fields) await client.invalidateQueries({ queryKey: queryKeys.fields.of(input.project) })
    toast.success(tp(count, 'Imported {count} task', 'Imported {count} tasks'))
    open.value = false
  },
})
function submit() {
  if (!ready.value || run.isPending.value) return
  run.mutate({
    project: projectId.value,
    rows: preview.value!.rows as unknown as Json,
    milestones: grouped.value,
    fields: withFields.value,
  })
}
</script>

<template>
  <UiDialog
    v-model:open="open"
    wide
    :title="t('Import tasks from CSV')"
    :description="
      t(
        'Up to {count} tasks. A “Title” column is required; Status, Priority, Type, Labels, Milestone, Start date, Due date, Estimate and Story points are optional.',
        { count: MAX_IMPORT_ROWS },
      )
    "
  >
    <p v-if="fields.fields.length" class="mb-2 text-xs text-muted">
      {{ t('Use an exported CSV as a template for custom fields.') }}
    </p>
    <input
      type="file"
      accept=".csv,text/csv"
      :aria-label="t('CSV file')"
      class="text-xs"
      :disabled="run.isPending.value"
      @change="choose"
    />
    <div v-if="preview" class="mt-3" aria-live="polite">
      <div v-if="preview.errors.length" class="text-destructive" role="alert">
        <p class="font-medium">{{ t('Nothing will be imported until these are fixed:') }}</p>
        <ul class="mt-1 max-h-40 list-disc overflow-y-auto pl-5 text-xs">
          <li v-for="error in preview.errors.slice(0, 50)" :key="error">{{ error }}</li>
        </ul>
        <p v-if="preview.errors.length > 50" class="mt-1 text-xs">
          {{ t('and {count} more.', { count: preview.errors.length - 50 }) }}
        </p>
      </div>
      <template v-else>
        <p class="font-medium">
          {{ t('{count} tasks ready from {file}', { count: preview.rows.length, file: fileName }) }}
        </p>
        <p v-if="preview.ignored.length" class="text-xs text-muted">
          {{ t('Not imported: {columns}.', { columns: preview.ignored.join(', ') }) }}
        </p>
        <div class="mt-2 max-h-56 overflow-auto rounded-lg border">
          <table class="w-full text-left text-xs">
            <thead class="sticky top-0 bg-elevated text-subtle">
              <tr>
                <th class="px-2 py-1 font-medium">{{ t('Title') }}</th>
                <th class="px-2 py-1 font-medium">{{ t('Status') }}</th>
                <th class="px-2 py-1 font-medium">{{ t('Due') }}</th>
                <th v-if="grouped" class="px-2 py-1 font-medium">{{ t('Milestone') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, index) in preview.rows" :key="index" class="border-t">
                <td class="px-2 py-1">{{ row.title }}</td>
                <td class="px-2 py-1 text-muted">
                  {{ board.columns.find((c) => c.id === row.column_id)?.name ?? t('Default') }}
                </td>
                <td class="px-2 py-1 text-muted tabular-nums">{{ row.due_date ?? '' }}</td>
                <td v-if="grouped" class="px-2 py-1 text-muted">
                  {{ board.milestones?.find((m) => m.id === row.milestone_id)?.name ?? '' }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>
    <template #footer>
      <UiButton variant="ghost" @click="open = false">{{ t('Cancel') }}</UiButton>
      <UiButton variant="primary" :disabled="!ready" :loading="run.isPending.value" @click="submit">{{
        t('Import')
      }}</UiButton>
    </template>
  </UiDialog>
</template>
