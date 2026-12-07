<script setup lang="ts">
import { Bell, Pencil, Plus, Trash2 } from '@lucide/vue'
import { addDays, format, parseISO } from 'date-fns'
import type { ReminderKind } from '#shared/types/reminders'
import type { TaskDetail } from '#shared/types/models'
import { formatDateTime } from '#shared/utils/dates'
import { t, tp } from '#shared/utils/i18n'
import { useReminderActions, useTaskReminders } from '~/features/reminders/queries'
import { useAppContext } from '~/features/workspaces/queries'

/** Reminders are personal, so anyone who can open the task can set their own. */
const props = defineProps<{ task: TaskDetail }>()
const taskId = computed(() => props.task.id)
const query = useTaskReminders(taskId)
const actions = useReminderActions(taskId)
const { dateStyle, timeFormat } = usePrefs()
const context = useAppContext()
const missing = computed(() => isMissingFeature(query.error.value))
const reminders = computed(() => query.data.value ?? [])

interface Form {
  id?: string
  kind: ReminderKind
  at: string
  days: number
  time: string
  timezone?: string
  originalAt?: string
  note: string
}
const form = ref<Form | null>(null)
const error = ref('')
const LOCAL = "yyyy-MM-dd'T'HH:mm"
const defaults = () => {
  const prefs = context.data.value?.notification_preferences
  return { days: prefs?.reminder_lead_days ?? 1, time: (prefs?.reminder_time ?? '09:00').slice(0, 5) }
}
function add() {
  const { days, time } = defaults()
  error.value = ''
  form.value = {
    kind: props.task.due_date ? 'before_due' : 'at',
    at: `${format(addDays(new Date(), 1), 'yyyy-MM-dd')}T${time}`,
    days,
    time,
    note: '',
  }
}
function edit(reminder: (typeof reminders.value)[number]) {
  const { days, time } = defaults()
  error.value = ''
  form.value = {
    id: reminder.id,
    kind: reminder.kind as ReminderKind,
    at: reminder.remind_at
      ? format(parseISO(reminder.remind_at), LOCAL)
      : `${format(new Date(), 'yyyy-MM-dd')}T${time}`,
    days: reminder.days_before ?? days,
    time: reminder.at_time?.slice(0, 5) ?? time,
    timezone: reminder.kind === 'before_due' ? reminder.timezone : undefined,
    originalAt: reminder.kind === 'at' ? (reminder.remind_at ?? undefined) : undefined,
    note: reminder.note,
  }
}

async function submit() {
  const value = form.value
  if (!value || actions.save.isPending.value) return
  const original = value.originalAt ? parseISO(value.originalAt) : null
  const at =
    value.kind === 'at' ? (original && format(original, LOCAL) === value.at ? original : new Date(value.at)) : null
  error.value =
    value.kind === 'at'
      ? !value.at || Number.isNaN(at!.getTime()) || format(at!, LOCAL) !== value.at
        ? t('Choose a date and time.')
        : at! <= new Date()
          ? t('That time has already passed.')
          : ''
      : !value.time
        ? t('Choose a time.')
        : !Number.isInteger(Number(value.days)) || value.days < 0 || value.days > 30
          ? t('Choose between 0 and 30 days.')
          : ''
  if (error.value) return
  try {
    await actions.save.mutateAsync({
      id: value.id,
      kind: value.kind,
      note: value.note.trim(),
      ...(at
        ? { at: at.toISOString() }
        : { daysBefore: Number(value.days), time: value.time, timezone: value.timezone }),
    })
    form.value = null
  } catch {
    // The toast explains; what was typed stays.
  }
}

const when = (days: number) =>
  days === 0 ? t('On the due date') : tp(days, '{count} day before the due date', '{count} days before the due date')
const moment = (value: string) => formatDateTime(value, dateStyle.value, timeFormat.value)
</script>

<template>
  <section v-if="!missing && !task.archived_at" aria-labelledby="reminders-heading">
    <div class="flex items-center gap-2">
      <h3 id="reminders-heading" class="mr-auto text-xs font-semibold">{{ t('My reminders') }}</h3>
      <UiButton v-if="!form && query.data.value && reminders.length < 10" variant="ghost" size="sm" @click="add"
        ><Plus />{{ t('Add reminder') }}</UiButton
      >
    </div>
    <p v-if="query.error.value && !query.data.value" class="text-xs text-destructive" role="alert">
      {{ t('Reminders could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <p v-else-if="query.data.value && !reminders.length && !form" class="text-xs text-subtle">
      {{ t('No reminders on this task.') }}
    </p>
    <ul v-if="reminders.length" class="divide-y text-xs">
      <li v-for="r in reminders" :key="r.id" class="flex items-center gap-2 py-1">
        <Bell class="size-3.5 shrink-0 text-subtle" aria-hidden="true" />
        <span class="min-w-0 flex-1" :class="r.delivered_at && 'text-subtle'">
          <span class="block">
            <template v-if="r.kind === 'before_due'"
              >{{ when(r.days_before ?? 0) }}<template v-if="r.remind_at"> · {{ moment(r.remind_at) }}</template
              ><template v-else> · {{ t('waiting for a due date') }}</template></template
            >
            <template v-else-if="r.remind_at">{{ moment(r.remind_at) }}</template>
            <template v-if="r.delivered_at"> · {{ t('sent') }}</template>
          </span>
          <span v-if="r.note" class="block break-words text-muted">{{ r.note }}</span>
        </span>
        <UiButton variant="ghost" size="icon-sm" :aria-label="t('Edit reminder')" @click="edit(r)"><Pencil /></UiButton>
        <UiButton variant="ghost" size="icon-sm" :aria-label="t('Delete reminder')" @click="actions.remove.mutate(r.id)"
          ><Trash2
        /></UiButton>
      </li>
    </ul>
    <form v-if="form" class="mt-2 flex flex-col gap-2 rounded-lg bg-sunken p-2.5" novalidate @submit.prevent="submit">
      <UiSelect v-model="form.kind" class="w-full" :aria-label="t('Kind of reminder')">
        <option value="before_due" :disabled="!task.due_date">
          {{ task.due_date ? t('Before the due date') : t('Before the due date (add a due date first)') }}
        </option>
        <option value="at">{{ t('At a date and time') }}</option>
      </UiSelect>
      <UiInput v-if="form.kind === 'at'" v-model="form.at" type="datetime-local" :aria-label="t('Date and time')" />
      <div v-else class="flex flex-wrap items-center gap-2">
        <UiInput
          v-model.number="form.days"
          type="number"
          min="0"
          max="30"
          class="w-20"
          :aria-label="t('Days before')"
        />
        <span class="text-xs text-muted">{{ t('days before, at') }}</span>
        <UiInput v-model="form.time" type="time" class="w-28" :aria-label="t('Time')" />
        <span v-if="form.timezone" class="text-xs text-muted">{{ form.timezone }}</span>
      </div>
      <UiInput v-model="form.note" maxlength="200" :placeholder="t('Note (optional)')" :aria-label="t('Note')" />
      <p v-if="error" class="text-xs text-destructive" role="alert">{{ error }}</p>
      <div class="flex justify-end gap-2">
        <UiButton variant="ghost" size="sm" @click="form = null">{{ t('Cancel') }}</UiButton>
        <UiButton type="submit" variant="primary" size="sm" :loading="actions.save.isPending.value">{{
          t('Save reminder')
        }}</UiButton>
      </div>
    </form>
  </section>
</template>
