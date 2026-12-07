<script setup lang="ts">
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { PRIORITIES, TASK_TYPES } from '#shared/constants'
import { taskTitleSchema } from '#shared/schemas'
import type { Tables, TablesInsert } from '#shared/types/database.types'
import type { FieldValue, TaskFieldValues } from '#shared/types/fields'
import { NO_FIELDS } from '#shared/utils/fields'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

type Form = Tables<'project_task_forms'>
type Config = TablesInsert<'project_task_forms'>
const { projectId, board, fields } = useProjectContext()
const client = useQueryClient()
const db = useDb()
const { announce, announceChange } = useProjectChannel()
const query = useQuery({
  queryKey: queryKeys.taskRequestForm.of(projectId),
  queryFn: async () => {
    const { data, error } = await db
      .from('project_task_forms')
      .select('*')
      .eq('project_id', projectId.value)
      .maybeSingle()
    if (error) throw error
    return data
  },
})
const form = computed(() => (query.isError.value ? null : query.data.value))
const configuredFields = computed(() => fields.value.fields.filter((field) => form.value?.field_ids.includes(field.id)))
const required = (id: string) => form.value?.required_field_ids.includes(id) ?? false
const invalidFields = ref<Record<string, boolean>>({})
const fieldsReady = computed(() => fields.value !== NO_FIELDS)
const canManage = computed(
  () => board.value.can_manage && board.value.can_edit && fieldsReady.value && !query.isError.value,
)
const choices = computed(() => [
  { value: 'off', label: t('Hidden') },
  { value: 'optional', label: t('Optional') },
  { value: 'required', label: t('Required') },
])
const config = ref<Config | null>(null)
const configVersion = ref<string | null>(null)
const configError = ref('')
function configure() {
  const existing = form.value
  configVersion.value = existing?.updated_at ?? null
  configError.value = ''
  const ids = new Set(fields.value.fields.map((field) => field.id))
  config.value = {
    project_id: projectId.value,
    title: existing?.title ?? t('Task request form'),
    description: existing?.description ?? '',
    enabled: existing?.enabled ?? false,
    default_type: existing?.default_type ?? 'task',
    default_priority: existing?.default_priority ?? 'none',
    column_id: existing?.column_id ?? null,
    assignee_id: board.value.members.some((member) => member.user_id === existing?.assignee_id)
      ? (existing?.assignee_id ?? null)
      : null,
    description_mode: existing?.description_mode ?? 'optional',
    due_mode: existing?.due_mode ?? 'off',
    field_ids: existing?.field_ids.filter((id) => ids.has(id)) ?? [],
    required_field_ids: existing?.required_field_ids.filter((id) => ids.has(id)) ?? [],
  }
}
function setDefault(field: 'column_id' | 'assignee_id', value: string) {
  if (config.value) config.value[field] = value || null
}
function setField(id: string, mode: string) {
  if (!config.value) return
  config.value.field_ids = config.value.field_ids.filter((value) => value !== id)
  config.value.required_field_ids = config.value.required_field_ids.filter((value) => value !== id)
  if (mode !== 'off') config.value.field_ids.push(id)
  if (mode === 'required') config.value.required_field_ids.push(id)
}
const saveConfig = useMutation({
  meta: { silent: true },
  mutationFn: async (input: { config: Config; version: string | null }) => {
    const { project_id, ...values } = input.config
    if (input.version === null) return check(db.from('project_task_forms').insert(input.config))
    const rows = await unwrap(
      db
        .from('project_task_forms')
        .update(values)
        .eq('project_id', project_id)
        .eq('updated_at', input.version)
        .select('project_id'),
    )
    if (!rows.length)
      throw Object.assign(new Error('This request form changed. Reopen it before submitting.'), { code: 'P0001' })
  },
})
async function persist() {
  const current = config.value
  if (!current || !current.title.trim() || !canManage.value || saveConfig.isPending.value) return
  configError.value = ''
  try {
    await saveConfig.mutateAsync({ config: { ...current, title: current.title.trim() }, version: configVersion.value })
    config.value = null
    await query.refetch()
  } catch (cause) {
    configError.value = toMessage(cause)
    void query.refetch()
  }
}

const title = ref('')
const description = ref('')
const due = ref('')
const customValues = ref<TaskFieldValues>({})
const submissionId = ref<string>()
const created = ref<string>()
const submitError = ref('')
const send = useMutation({
  meta: { silent: true },
  mutationFn: (args: {
    settings: Form
    submission: string
    title: string
    description: string
    due: string | null
    fields: TaskFieldValues
  }) =>
    unwrap(
      db.rpc('submit_project_task_form', {
        p_project: args.settings.project_id,
        p_submission: args.submission,
        p_form_version: args.settings.updated_at,
        p_title: args.title,
        p_description: args.description,
        p_due: args.due,
        p_fields: args.fields,
      }),
    ),
})
function setValue(id: string, value: FieldValue | null) {
  if (value === null) {
    customValues.value = Object.fromEntries(Object.entries(customValues.value).filter(([key]) => key !== id))
  } else customValues.value[id] = value
}
async function submit() {
  const settings = form.value
  if (!settings?.enabled || !board.value.can_edit || !fieldsReady.value || send.isPending.value) return
  const parsed = taskTitleSchema.safeParse(title.value)
  if (!parsed.success) return void (submitError.value = t('Enter a title.'))
  if (Object.entries(invalidFields.value).some(([id, invalid]) => invalid && settings.field_ids.includes(id)))
    return void (submitError.value = t('Correct the highlighted custom fields.'))
  const values = Object.fromEntries(
    Object.entries(customValues.value).filter(([id]) => settings.field_ids.includes(id)),
  )
  if (settings.required_field_ids.some((id) => values[id] === undefined))
    return void (submitError.value = t('Complete all required custom fields.'))
  submitError.value = ''
  submissionId.value ??= crypto.randomUUID()
  try {
    const id = await send.mutateAsync({
      settings,
      submission: submissionId.value,
      title: parsed.data,
      description: description.value,
      due: due.value || null,
      fields: values,
    })
    created.value = id
    submissionId.value = undefined
    title.value = ''
    description.value = ''
    due.value = ''
    customValues.value = {}
    invalidFields.value = {}
    announce(settings.project_id, [id])
    announceChange(settings.project_id, 'fields')
    for (const queryKey of [
      queryKeys.board.of(settings.project_id),
      queryKeys.fields.of(settings.project_id),
      queryKeys.home.all,
      queryKeys.projects.all,
      queryKeys.workload.all,
      queryKeys.timeline.all,
    ])
      void client.invalidateQueries({ queryKey })
  } catch (cause) {
    submitError.value = toMessage(cause)
    if ((cause as { code?: string }).code === 'P0001') void query.refetch()
  }
}
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-5">
    <div class="mx-auto max-w-2xl space-y-3">
      <header class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-semibold">{{ t('Task request form') }}</h2>
        <UiButton v-if="canManage && !config && !query.isPending.value" size="sm" @click="configure">
          {{ t('Configure form') }}
        </UiButton>
      </header>
      <ErrorState v-if="query.isError.value" :error="query.error.value" @retry="query.refetch()" />
      <UiSkeleton v-else-if="query.isPending.value" class="h-32" />
      <form
        v-else-if="config && canManage"
        class="space-y-3 rounded-xl bg-surface p-4 shadow-card"
        @submit.prevent="persist"
      >
        <UiField v-slot="{ id }" :label="t('Title')"
          ><UiInput :id="id" v-model="config.title" maxlength="100" required
        /></UiField>
        <UiField v-slot="{ id }" :label="t('Description')"
          ><UiTextarea :id="id" v-model="config.description" maxlength="1000"
        /></UiField>
        <div class="grid gap-3 sm:grid-cols-2">
          <UiField v-slot="{ id }" :label="t('Default task type')">
            <UiSelect :id="id" v-model="config.default_type">
              <option v-for="item in TASK_TYPES" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Default priority')">
            <UiSelect :id="id" v-model="config.default_priority">
              <option v-for="item in PRIORITIES" :key="item.value" :value="item.value">{{ t(item.label) }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Destination column')">
            <UiSelect
              :id="id"
              :model-value="config.column_id ?? ''"
              @update:model-value="setDefault('column_id', String($event ?? ''))"
            >
              <option value="">{{ t('Default') }}</option>
              <option v-for="column in board.columns" :key="column.id" :value="column.id">{{ column.name }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Default assignee')">
            <UiSelect
              :id="id"
              :model-value="config.assignee_id ?? ''"
              @update:model-value="setDefault('assignee_id', String($event ?? ''))"
            >
              <option value="">{{ t('Unassigned') }}</option>
              <option v-for="member in board.members" :key="member.user_id" :value="member.user_id">
                {{ member.full_name }}
              </option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Request description')">
            <UiSelect :id="id" v-model="config.description_mode">
              <option v-for="item in choices" :key="item.value" :value="item.value">{{ item.label }}</option>
            </UiSelect>
          </UiField>
          <UiField v-slot="{ id }" :label="t('Due date')">
            <UiSelect :id="id" v-model="config.due_mode">
              <option v-for="item in choices" :key="item.value" :value="item.value">{{ item.label }}</option>
            </UiSelect>
          </UiField>
        </div>
        <fieldset v-if="fields.fields.length" class="grid gap-3 border-t pt-3 sm:grid-cols-2">
          <legend class="text-xs text-muted">{{ t('Custom fields') }}</legend>
          <UiField v-for="field in fields.fields" :key="field.id" v-slot="{ id }" :label="field.name">
            <UiSelect
              :id="id"
              :model-value="
                config.required_field_ids.includes(field.id)
                  ? 'required'
                  : config.field_ids.includes(field.id)
                    ? 'optional'
                    : 'off'
              "
              @update:model-value="setField(field.id, String($event))"
            >
              <option v-for="item in choices" :key="item.value" :value="item.value">{{ item.label }}</option>
            </UiSelect>
          </UiField>
        </fieldset>
        <label class="flex items-center gap-2"
          ><UiCheckbox
            :model-value="config.enabled"
            :label="t('Accept requests')"
            @update:model-value="config.enabled = $event === true"
          />{{ t('Accept requests') }}</label
        >
        <p v-if="configError" role="alert" class="text-xs text-destructive">{{ configError }}</p>
        <div class="flex gap-2">
          <UiButton type="submit" variant="primary" :loading="saveConfig.isPending.value">{{
            t('Save changes')
          }}</UiButton>
          <UiButton variant="ghost" :disabled="saveConfig.isPending.value" @click="config = null">{{
            t('Cancel')
          }}</UiButton>
        </div>
      </form>
      <section
        v-else-if="!form?.enabled || !board.can_edit"
        class="rounded-xl bg-surface p-4 text-sm text-muted shadow-card"
      >
        {{ t('This request form is closed.') }}
      </section>
      <section v-else-if="created" class="space-y-3 rounded-xl bg-surface p-4 shadow-card">
        <p role="status">{{ t('Your request was submitted.') }}</p>
        <div class="flex flex-wrap gap-2">
          <UiButton as-child variant="primary"
            ><NuxtLink :to="`/t/${created}`">{{ t('Open task') }}</NuxtLink></UiButton
          >
          <UiButton @click="created = undefined">{{ t('Submit another request') }}</UiButton>
        </div>
      </section>
      <form v-else class="space-y-3 rounded-xl bg-surface p-4 shadow-card" @submit.prevent="submit">
        <h3 class="break-words font-semibold">{{ form.title }}</h3>
        <p v-if="form.description" class="whitespace-pre-wrap break-words text-sm text-muted">{{ form.description }}</p>
        <UiField v-slot="{ id }" :label="t('Task title')"
          ><UiInput :id="id" v-model="title" :disabled="send.isPending.value" maxlength="200" required
        /></UiField>
        <UiField v-if="form.description_mode !== 'off'" v-slot="{ id }" :label="t('Description')">
          <UiTextarea
            :id="id"
            v-model="description"
            :disabled="send.isPending.value"
            maxlength="4000"
            :required="form.description_mode === 'required'"
          />
        </UiField>
        <UiField v-if="form.due_mode !== 'off'" v-slot="{ id }" :label="t('Due date')">
          <UiInput
            :id="id"
            v-model="due"
            :disabled="send.isPending.value"
            type="date"
            :required="form.due_mode === 'required'"
          />
        </UiField>
        <UiField
          v-for="field in configuredFields"
          :key="field.id"
          v-slot="{ id }"
          :label="required(field.id) ? t('{name} (required)', { name: field.name }) : field.name"
        >
          <UiSelect
            v-if="field.kind === 'checkbox'"
            :id="id"
            :disabled="send.isPending.value"
            :model-value="customValues[field.id] === undefined ? '' : String(customValues[field.id])"
            :required="required(field.id)"
            @update:model-value="setValue(field.id, $event === '' ? null : $event === 'true')"
          >
            <option value="">{{ t('None') }}</option>
            <option value="true">{{ t('Yes') }}</option>
            <option value="false">{{ t('No') }}</option>
          </UiSelect>
          <FieldValueEditor
            v-else
            :id="id"
            :field="field"
            :value="customValues[field.id]"
            :disabled="send.isPending.value"
            @change="setValue(field.id, $event)"
            @validity="invalidFields[field.id] = !$event"
          />
        </UiField>
        <p v-if="submitError" role="alert" class="text-xs text-destructive">{{ submitError }}</p>
        <UiButton type="submit" variant="primary" :disabled="!fieldsReady" :loading="send.isPending.value">{{
          t('Submit request')
        }}</UiButton>
      </form>
    </div>
  </div>
</template>
