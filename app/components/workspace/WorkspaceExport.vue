<script setup lang="ts">
import { Download } from '@lucide/vue'
import type { Json } from '#shared/types/database.types'
import { toCsv } from '#shared/utils/csv'
import { msg, t } from '#shared/utils/i18n'
import { useProjects } from '~/features/projects/queries'
import { downloadCsv, downloadFile } from '~/utils/download'

const props = defineProps<{ workspaceId: string }>()
const choices = {
  projects: msg('Projects'),
  tasks: msg('Tasks'),
  fields: msg('Custom fields'),
  field_values: msg('Custom field values'),
  milestones: msg('Milestones'),
  sprints: msg('Sprints'),
  time_entries: msg('Time entries'),
  dependencies: msg('Dependencies'),
  goals: msg('Project goals'),
  goal_tasks: msg('Goal task links'),
  goal_milestones: msg('Goal milestone links'),
  notes: msg('Project notes'),
  relationships: msg('Task relationships'),
  retrospectives: msg('Retrospectives'),
} as const
type Dataset = keyof typeof choices
type Row = Record<string, Json | undefined>
const dataset = ref<Dataset>('projects')
const project = ref('')
const from = ref('')
const through = ref('')
const dateScoped = computed(() => dataset.value === 'time_entries' || dataset.value === 'notes')
const badRange = computed(() => dateScoped.value && !!from.value && !!through.value && from.value > through.value)
watch(dataset, () => {
  from.value = ''
  through.value = ''
  error.value = ''
  status.value = ''
})
const projects = useProjects()
const db = useDb()
const user = useUserId()
const pending = ref(false)
const status = ref('')
const error = ref('')
let disposed = false
onScopeDispose(() => {
  disposed = true
})
const maxRows = 5000
const pageSize = 100
const maxBytes = 8 * 1024 * 1024

async function save(format: 'csv' | 'json') {
  const actor = user.value
  if (pending.value || !actor || badRange.value) return
  const kind = dataset.value
  const projectId = project.value
  const workspace = props.workspaceId
  const first = dateScoped.value ? from.value || undefined : undefined
  const last = dateScoped.value ? through.value || undefined : undefined
  const exportedAt = new Date().toISOString()
  const rows: Row[] = []
  let cursor: string | undefined
  let bytes = 0
  pending.value = true
  status.value = ''
  error.value = ''
  try {
    for (let page = 0; page <= maxRows / pageSize; page++) {
      const chunk = await unwrap(
        db.rpc('export_workspace_data', {
          p_workspace: workspace,
          p_dataset: kind,
          p_project: projectId || undefined,
          p_after: cursor,
          p_from: first,
          p_to: last,
        }),
      )
      if (disposed || actor !== user.value) return
      const data = chunk.map((record) => record.data as Row)
      bytes += new Blob([JSON.stringify(data)]).size
      if (bytes > maxBytes) {
        error.value = t('This export is too large. Choose a project to narrow it.')
        return
      }
      rows.push(...data)
      if (rows.length > maxRows) {
        error.value = t('This export exceeds {count} rows. Choose a project to narrow it.', { count: maxRows })
        return
      }
      if (chunk.length < pageSize) break
      cursor = chunk.at(-1)!.cursor
    }
    if (!rows.length) {
      status.value = t('There are no rows to export.')
      return
    }
    const filename = `stackboard-${kind}-${exportedAt.slice(0, 10)}`
    if (format === 'json') {
      const body = JSON.stringify({
        format_version: 2,
        dataset: kind,
        workspace_id: workspace,
        project_id: projectId || null,
        exported_at: exportedAt,
        row_count: rows.length,
        from: first ?? null,
        through: last ?? null,
        rows,
      })
      downloadFile(`${filename}.json`, new Blob([body], { type: 'application/json;charset=utf-8' }))
    } else {
      const columns = Object.keys(rows[0]!).sort()
      const csv = toCsv([
        columns,
        ...rows.map((row) =>
          columns.map((key) => {
            const value = row[key]
            return typeof value === 'string' || typeof value === 'number' || value == null
              ? value
              : JSON.stringify(value)
          }),
        ),
      ])
      downloadCsv(`${filename}.csv`, csv)
    }
    status.value = t('Exported {count} rows.', { count: rows.length })
  } catch (cause) {
    error.value = toMessage(cause)
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <section aria-labelledby="workspace-export-heading">
    <h2 id="workspace-export-heading" class="font-semibold">{{ t('Workspace data export') }}</h2>
    <div class="mt-2 flex flex-wrap items-center gap-2">
      <UiSelect v-model="dataset" :disabled="pending" class="w-44" :aria-label="t('Export dataset')">
        <option v-for="(label, key) in choices" :key="key" :value="key">{{ t(label) }}</option>
      </UiSelect>
      <UiSelect v-model="project" :disabled="pending" class="w-44" :aria-label="t('Filter by project')">
        <option value="">{{ t('All projects') }}</option>
        <option v-for="item in projects.data.value ?? []" :key="item.id" :value="item.id">{{ item.name }}</option>
      </UiSelect>
      <UiButton size="sm" :disabled="pending || badRange" @click="save('csv')"
        ><Download />{{ t('Export CSV') }}</UiButton
      >
      <UiButton size="sm" :disabled="pending || badRange" @click="save('json')"
        ><Download />{{ t('Export JSON') }}</UiButton
      >
    </div>
    <div v-if="dateScoped" class="mt-2 flex flex-wrap gap-2">
      <UiField v-slot="{ id }" :label="t('Start date')"
        ><UiInput :id="id" v-model="from" type="date" :disabled="pending"
      /></UiField>
      <UiField
        v-slot="{ id, invalid }"
        :label="t('End date')"
        :error="badRange ? t('The end date must be on or after the start date.') : undefined"
      >
        <UiInput :id="id" v-model="through" type="date" :disabled="pending" :aria-invalid="invalid" />
      </UiField>
    </div>
    <p v-if="dateScoped" class="mt-1 text-xs text-subtle">
      {{
        dataset === 'notes'
          ? t('Note dates use the most recent edit in UTC.')
          : t('Time entry dates use the recorded work day.')
      }}
    </p>
    <p v-if="pending || status" class="mt-2 text-xs text-muted" role="status">
      {{ pending ? t('Preparing export…') : status }}
    </p>
    <p v-if="error" class="mt-2 text-xs text-destructive" role="alert">{{ error }}</p>
  </section>
</template>
