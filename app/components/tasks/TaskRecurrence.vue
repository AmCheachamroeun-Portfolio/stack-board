<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import type { Database } from '#shared/types/database.types'
import type { Frequency, TaskDetail } from '#shared/types/models'
import { formatDate } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'

const props = defineProps<{ task: TaskDetail; canEdit: boolean }>()
const db = useDb()
const { tasks } = useProjectContext()
const { dateStyle } = usePrefs()
const panel = useTaskPanel()
const editing = ref(false)
const hasRule = computed(() => !!props.task.recurrence && !props.task.recurrence.spent)
const frequencies: Record<Frequency, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
  yearly: 'Yearly',
}
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const settings = useQuery({
  queryKey: computed(() => [...queryKeys.taskRecurrence.of(props.task.id), props.task.due_date] as const),
  enabled: hasRule,
  queryFn: async ({ signal }) => {
    const taskId = props.task.id
    const [rule, dates] = await Promise.all([
      unwrap(
        db
          .from('task_recurrences')
          .select('interval_count, weekdays, ends_on, max_occurrences, occurrence_count, paused, skip_next, timezone')
          .eq('task_id', taskId)
          .abortSignal(signal)
          .single(),
      ),
      unwrap(db.rpc('preview_task_recurrence', { p_task: taskId }).abortSignal(signal)),
    ])
    return { rule, dates }
  },
})
const rule = computed(() => settings.data.value?.rule)
const frequency = ref<Frequency | ''>('')
const interval = ref<string | number>(1)
const selectedDays = ref<number[]>([])
const end = ref('')
const maximum = ref<string | number>('')
const paused = ref(false)
const skip = ref(false)
function edit() {
  if (!props.canEdit || (hasRule.value && !rule.value)) return
  frequency.value = props.task.recurrence?.frequency ?? 'weekly'
  interval.value = rule.value?.interval_count ?? 1
  selectedDays.value = [...(rule.value?.weekdays ?? [])]
  end.value = rule.value?.ends_on ?? ''
  maximum.value = rule.value?.max_occurrences ?? ''
  paused.value = rule.value?.paused ?? false
  skip.value = rule.value?.skip_next ?? false
  editing.value = true
}
function dayChanged(day: number, checked: boolean) {
  selectedDays.value = checked
    ? [...new Set([...selectedDays.value, day])].sort((a, b) => a - b)
    : selectedDays.value.filter((item) => item !== day)
}
function persist(
  next: Frequency | '',
  input: {
    interval: number
    days: number[]
    end: string | null
    max: number | null
    paused: boolean
    skip: boolean
  },
  afterSave?: () => void,
) {
  if (!props.canEdit || tasks.repeat.isPending.value || props.task.recurrence?.spent) return
  const active = !!next
  const args: Database['public']['Functions']['configure_task_recurrence']['Args'] = {
    p_task: props.task.id,
    p_frequency: next || null,
    p_interval: active ? input.interval : 1,
    p_weekdays: next === 'weekly' ? input.days : [],
    p_ends_on: active ? input.end : null,
    p_max: active ? input.max : null,
    p_paused: active && input.paused,
    p_skip_next: active && input.skip,
    p_timezone: rule.value?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
  }
  tasks.repeat.mutate(args, { onSuccess: afterSave })
}
function quickChange(value: string | number | null | undefined) {
  const next = String(value || '') as Frequency | ''
  if (hasRule.value && !rule.value) return
  persist(next, {
    interval: rule.value?.interval_count ?? 1,
    days: rule.value?.weekdays ?? [],
    end: rule.value?.ends_on ?? null,
    max: rule.value?.max_occurrences ?? null,
    paused: rule.value?.paused ?? false,
    skip: rule.value?.skip_next ?? false,
  })
}
function save() {
  persist(
    frequency.value,
    {
      interval: Number(interval.value),
      days: selectedDays.value,
      end: end.value || null,
      max: maximum.value === '' ? null : Number(maximum.value),
      paused: paused.value,
      skip: skip.value,
    },
    () => {
      editing.value = false
    },
  )
}
</script>

<template>
  <div v-if="task.recurrence?.spent" class="flex flex-wrap items-center gap-2">
    <span>{{ t(frequencies[task.recurrence.frequency]) }}</span>
    <UiButton
      v-if="task.recurrence.next_task_id"
      variant="link"
      size="sm"
      class="px-0"
      @click="panel.open(task.recurrence.next_task_id)"
      >{{ t('Open next occurrence') }}</UiButton
    >
    <span v-else class="text-xs text-subtle">{{ t('Series ended') }}</span>
  </div>
  <div v-else class="space-y-1">
    <ErrorState v-if="hasRule && settings.error.value" :error="settings.error.value" @retry="settings.refetch()" />
    <div v-else class="flex flex-wrap items-center gap-2">
      <UiSelect
        v-if="canEdit"
        class="w-40"
        :model-value="task.recurrence?.frequency ?? ''"
        :aria-label="t('Repeats')"
        :disabled="tasks.repeat.isPending.value || (hasRule && !rule)"
        @update:model-value="quickChange"
      >
        <option value="">{{ t('Does not repeat') }}</option>
        <option v-for="(name, value) in frequencies" :key="value" :value="value">{{ t(name) }}</option>
      </UiSelect>
      <span v-else>{{ task.recurrence ? t(frequencies[task.recurrence.frequency]) : t('Does not repeat') }}</span>
      <span v-if="rule?.paused" class="text-xs text-warning">{{ t('Paused') }}</span>
      <span v-else-if="rule && rule.interval_count > 1" class="text-xs text-subtle">
        {{ t('Interval: {count}', { count: rule.interval_count }) }}
      </span>
      <UiButton
        v-if="canEdit"
        size="sm"
        variant="ghost"
        :disabled="tasks.repeat.isPending.value || (hasRule && !rule)"
        @click="edit"
      >
        {{ t('Set recurrence') }}
      </UiButton>
    </div>
    <p v-if="hasRule && !rule?.paused" class="text-xs text-subtle">
      {{ t('Next one is created when this is completed') }}
    </p>
    <p v-if="settings.data.value?.dates.length && !rule?.paused" class="break-words text-xs text-subtle">
      {{ t('Upcoming dates') }} · {{ settings.data.value.dates.map((day) => formatDate(day, dateStyle)).join(' · ') }}
    </p>
  </div>

  <UiDialog v-model:open="editing" :title="t('Set recurrence')">
    <form id="task-recurrence-form" class="space-y-3" @submit.prevent="save">
      <UiField v-slot="{ id }" :label="t('Repeats')">
        <UiSelect :id="id" v-model="frequency" class="w-full">
          <option value="">{{ t('Does not repeat') }}</option>
          <option v-for="(name, value) in frequencies" :key="value" :value="value">{{ t(name) }}</option>
        </UiSelect>
      </UiField>
      <template v-if="frequency">
        <div class="grid grid-cols-2 gap-2">
          <UiField v-slot="{ id }" :label="t('Repeat interval')">
            <UiInput :id="id" v-model="interval" type="number" min="1" max="52" required />
          </UiField>
          <UiField v-slot="{ id }" :label="t('End date')">
            <UiInput :id="id" v-model="end" type="date" />
          </UiField>
        </div>
        <fieldset v-if="frequency === 'weekly'" class="flex flex-wrap gap-2">
          <legend class="mb-1 text-xs font-medium">{{ t('Repeat on') }}</legend>
          <label v-for="(day, index) in days" :key="day" class="flex items-center gap-1 text-xs">
            <UiCheckbox
              :label="t(day)"
              :model-value="selectedDays.includes(index + 1)"
              @update:model-value="dayChanged(index + 1, $event === true)"
            />
            {{ t(day) }}
          </label>
        </fieldset>
        <UiField
          v-slot="{ id }"
          :label="t('Maximum occurrences')"
          :hint="t('Includes the current occurrence and earlier occurrences counted in this series.')"
        >
          <UiInput :id="id" v-model="maximum" type="number" min="1" max="10000" />
        </UiField>
        <label class="flex items-center gap-2 text-sm">
          <UiCheckbox v-model="paused" :label="t('Pause recurrence')" />{{ t('Pause recurrence') }}
        </label>
        <label class="flex items-center gap-2 text-sm">
          <UiCheckbox v-model="skip" :label="t('Skip the next date')" />{{ t('Skip the next date') }}
        </label>
      </template>
    </form>
    <template #footer>
      <UiButton variant="ghost" @click="editing = false">{{ t('Cancel') }}</UiButton>
      <UiButton
        type="submit"
        form="task-recurrence-form"
        variant="primary"
        :disabled="!canEdit"
        :loading="tasks.repeat.isPending.value"
        >{{ t('Save') }}</UiButton
      >
    </template>
  </UiDialog>
</template>
