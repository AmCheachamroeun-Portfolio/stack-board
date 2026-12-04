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
} as const
type Dataset = keyof typeof choices
type Row = Record<string, Json | undefined>
const dataset = ref<Dataset>('projects')
const project = ref('')
const projects = useProjects()
const db = useDb()
const user = useUserId()
const pending = ref(false)
const status = ref('')
const error = ref('')
let disposed = false
onScopeDispose(() => { disposed = true })
const maxRows = 5000
const pageSize = 100
const maxBytes = 8 * 1024 * 1024

async function save(format: 'csv' | 'json') {
  const actor = user.value
  if (pending.value || !actor) return
  const kind = dataset.value
  const projectId = project.value
  const workspace = props.workspaceId
  const rows: Row[] = []
  let cursor: string | undefined
  let bytes = 0
  pending.value = true
  status.value = ''
  error.value = ''
  try {
    for (let page = 0; page <= maxRows / pageSize; page++) {
      const chunk = await unwrap(db.rpc('export_workspace_rows', {
        p_workspace: workspace,
        p_dataset: kind,
        p_project: projectId || undefined,
        p_after: cursor,
      }))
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
    const filename = `stackboard-${kind}-${new Date().toISOString().slice(0, 10)}`
    if (format === 'json') {
      const body = JSON.stringify({ format_version: 1, dataset: kind, workspace_id: workspace, rows })
      downloadFile(`${filename}.json`, new Blob([body], { type: 'application/json;charset=utf-8' }))
    } else {
      const columns = Object.keys(rows[0]!).sort()
      const csv = toCsv([columns, ...rows.map((row) => columns.map((key) => {
        const value = row[key]
        return typeof value === 'string' || typeof value === 'number' || value == null ? value : JSON.stringify(value)
      }))])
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
      <UiButton size="sm" :disabled="pending" @click="save('csv')"><Download />{{ t('Export CSV') }}</UiButton>
      <UiButton size="sm" :disabled="pending" @click="save('json')"><Download />{{ t('Export JSON') }}</UiButton>
    </div>
    <p v-if="pending || status" class="mt-2 text-xs text-muted" role="status">{{ pending ? t('Preparing export…') : status }}</p>
    <p v-if="error" class="mt-2 text-xs text-destructive" role="alert">{{ error }}</p>
  </section>
</template>
