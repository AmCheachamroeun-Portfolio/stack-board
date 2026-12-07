<script setup lang="ts">
import { CalendarOff, ChevronLeft, ChevronRight, Trash2 } from '@lucide/vue'
import { addMonths, eachDayOfInterval, endOfMonth, format, parseISO, startOfMonth } from 'date-fns'
import { availabilitySchema, fieldErrors, holidaySchema } from '#shared/schemas'
import type { AvailabilityException, Workload } from '#shared/types/workload'
import { formatDate, toDateKey } from '#shared/utils/dates'
import { t, msg } from '#shared/utils/i18n'
import { dayFor, exceptionText, hoursText, type Day, type DayState } from '#shared/utils/workload'
import { useCapacityActions } from '~/features/workload/queries'

const props = defineProps<{
  data: Workload
  workspaceId: string
  /** Any date in the month shown. */
  month: string
  /** Narrows the table to one person. */
  person: string | null
}>()
const emit = defineEmits<{ 'update:month': [value: string] }>()
const actions = useCapacityActions(computed(() => props.workspaceId))
const { dateStyle } = usePrefs()
const today = toDateKey(new Date())

const first = computed(() => startOfMonth(parseISO(props.month)))
const title = computed(() => format(first.value, 'MMMM yyyy'))
const days = computed(() =>
  eachDayOfInterval({ start: first.value, end: endOfMonth(first.value) }).map((date) => ({
    key: toDateKey(date),
    number: format(date, 'd'),
    weekday: format(date, 'EEEEE'),
    label: format(date, 'EEEE d MMMM'),
  })),
)
const step = (by: number) => emit('update:month', toDateKey(addMonths(first.value, by)))

const STYLE: Record<DayState, { mark: string; name: string; cell: string }> = {
  working: { mark: '', name: msg('Working'), cell: '' },
  rest: { mark: '·', name: msg('Not a working day'), cell: 'bg-active text-subtle' },
  holiday: { mark: 'H', name: msg('Holiday'), cell: 'bg-primary-soft font-semibold text-primary' },
  leave: { mark: 'L', name: msg('Leave'), cell: 'bg-active font-semibold text-warning' },
  unavailable: { mark: 'U', name: msg('Unavailable'), cell: 'bg-active font-semibold text-destructive' },
  adjusted: { mark: 'A', name: msg('Adjusted hours'), cell: 'bg-active font-semibold text-foreground' },
}
const LEGEND = (['holiday', 'leave', 'unavailable', 'adjusted', 'rest'] as const).map((state) => STYLE[state])

const describe = (day: Day) =>
  day.state === 'holiday'
    ? t('Holiday: {name}', { name: day.holiday ?? '' })
    : day.hours
      ? `${t(STYLE[day.state].name)}, ${hoursText(day.hours)}`
      : t(STYLE[day.state].name)
const shown = (day: Day) => (day.state === 'working' ? String(Math.round(day.hours * 10) / 10) : STYLE[day.state].mark)

const rows = computed(() =>
  props.data.members
    .filter((m) => !props.person || m.user_id === props.person)
    .map((member) => {
      const of = dayFor(member, props.data.default, props.data.exceptions, props.data.holidays)
      const cells = days.value.map((d) => ({ ...d, day: of(d.key) }))
      return { member, cells, total: cells.reduce((sum, c) => sum + c.day.hours, 0) }
    }),
)

// Holidays from the month shown onward; the read already limits how far ahead.
const holidays = computed(() => (props.data.holidays ?? []).filter((h) => h.day >= toDateKey(first.value)))
const HOLIDAYS_SHOWN = 12
const holiday = reactive({ day: '', name: '' })
const holidayErrors = ref<Record<string, string>>({})
async function addHoliday() {
  const parsed = holidaySchema.safeParse(holiday)
  holidayErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  try {
    await actions.addHoliday.mutateAsync(parsed.data)
    Object.assign(holiday, { day: '', name: '' })
  } catch {
    // The toast explains; the fields keep what was typed.
  }
}

const mine = computed(() => props.data.exceptions.filter((e) => e.user_id === props.data.user_id))
const removable = (e: AvailabilityException) =>
  props.data.can_configure || (e.created_by === props.data.user_id && e.kind !== 'adjustment')
const away = reactive({ kind: 'leave' as 'leave' | 'unavailable', from: '', to: '', hours: '0' })
const awayErrors = ref<Record<string, string>>({})
async function addAway() {
  const parsed = availabilitySchema.safeParse({ ...away, hours: away.kind === 'leave' ? '0' : away.hours })
  awayErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success || !props.data.user_id) return
  try {
    await actions.addException.mutateAsync({ userId: props.data.user_id, kind: away.kind, ...parsed.data })
    Object.assign(away, { from: '', to: '', hours: '0' })
  } catch {
    // The toast explains; the fields keep what was typed.
  }
}
const span = (e: AvailabilityException) =>
  e.start_date === e.end_date
    ? formatDate(e.start_date, dateStyle.value)
    : t('{from} to {to}', {
        from: formatDate(e.start_date, dateStyle.value),
        to: formatDate(e.end_date, dateStyle.value),
      })
</script>

<template>
  <EmptyState
    v-if="!data.holidays"
    :icon="CalendarOff"
    :title="t('Team availability is not available yet')"
    :description="t('This database needs the team availability update before holidays and time away can be planned.')"
  />
  <template v-else>
    <section class="rounded-xl bg-surface p-3 shadow-card sm:p-4" aria-labelledby="month-heading">
      <header class="flex flex-wrap items-center gap-1">
        <h2 id="month-heading" class="mr-auto font-semibold" aria-live="polite">{{ title }}</h2>
        <UiButton variant="ghost" size="icon-sm" :aria-label="t('Previous month')" @click="step(-1)"
          ><ChevronLeft
        /></UiButton>
        <UiButton variant="ghost" size="sm" @click="emit('update:month', today)">{{ t('This month') }}</UiButton>
        <UiButton variant="ghost" size="icon-sm" :aria-label="t('Next month')" @click="step(1)"
          ><ChevronRight
        /></UiButton>
      </header>
      <div
        class="mt-2 overflow-x-auto"
        role="region"
        :aria-label="t('Availability in {period}', { period: title })"
        tabindex="0"
      >
        <table class="w-full border-separate border-spacing-0.5 text-[0.6875rem] tabular-nums">
          <caption class="sr-only">
            {{
              t('Hours each person is available on each day of {period}', { period: title })
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col" class="sticky left-0 z-10 bg-surface text-left font-medium">{{ t('Person') }}</th>
              <th
                v-for="d in days"
                :key="d.key"
                scope="col"
                class="min-w-6 font-medium text-subtle"
                :class="d.key === today && 'text-primary underline'"
                :aria-label="d.label"
              >
                <span class="block text-[0.625rem]" aria-hidden="true">{{ d.weekday }}</span>
                <span aria-hidden="true">{{ d.number }}</span>
              </th>
              <th scope="col" class="pl-1 text-right font-medium">{{ t('Hours') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.member.user_id">
              <th
                scope="row"
                class="sticky left-0 z-10 max-w-28 truncate bg-surface pr-2 text-left font-medium sm:max-w-44"
              >
                {{ row.member.full_name }}
              </th>
              <td
                v-for="c in row.cells"
                :key="c.key"
                class="h-6 rounded-sm text-center"
                :class="STYLE[c.day.state].cell"
                :title="`${row.member.full_name}, ${c.label}: ${describe(c.day)}`"
                :data-day="c.key"
                :data-state="c.day.state"
              >
                <span aria-hidden="true">{{ shown(c.day) }}</span>
                <span class="sr-only">{{ describe(c.day) }}</span>
              </td>
              <td class="pl-1 text-right font-semibold">{{ hoursText(row.total) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ul class="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[0.6875rem] text-muted" :aria-label="t('Key')">
        <li v-for="l in LEGEND" :key="l.name" class="flex items-center gap-1">
          <span class="inline-flex size-4 items-center justify-center rounded-sm" :class="l.cell" aria-hidden="true">{{
            l.mark
          }}</span>{{ t(l.name) }}
        </li>
        <li>{{ t('A number is the hours available that day.') }}</li>
      </ul>
    </section>

    <section
      v-if="data.can_record_own"
      class="flex flex-col gap-2 rounded-xl bg-surface p-3 shadow-card sm:p-4"
      aria-labelledby="own-away-heading"
    >
      <h2 id="own-away-heading" class="font-semibold">{{ t('Your time away') }}</h2>
      <p v-if="!mine.length" class="text-xs text-subtle">{{ t('Nothing current or coming.') }}</p>
      <ul v-else class="flex flex-col gap-1">
        <li v-for="e in mine" :key="e.id" class="flex items-center gap-2 text-xs">
          <span class="min-w-0 flex-1 tabular-nums">{{ span(e) }}: {{ exceptionText(e) }}</span>
          <UiButton
            v-if="removable(e)"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Remove {name}', { name: span(e) })"
            @click="actions.removeException.mutate(e.id)"
            ><Trash2
          /></UiButton>
          <span v-else class="text-subtle">{{ t('set by an administrator') }}</span>
        </li>
      </ul>
      <form
        class="grid items-start gap-2 sm:grid-cols-[9rem_1fr_1fr_7rem_auto]"
        :aria-label="t('Add time away')"
        @submit.prevent="addAway"
      >
        <UiField v-slot="{ id }" :label="t('Kind')"
          ><UiSelect :id="id" v-model="away.kind" select-class="h-8"
            ><option value="leave">{{ t('Leave') }}</option>
            <option value="unavailable">{{ t('Unavailable') }}</option></UiSelect
          ></UiField
        >
        <UiField v-slot="{ id, invalid }" :label="t('First day')" :error="awayErrors.from"
          ><UiInput :id="id" v-model="away.from" type="date" :aria-invalid="invalid"
        /></UiField>
        <UiField v-slot="{ id, invalid }" :label="t('Last day')" :error="awayErrors.to"
          ><UiInput :id="id" v-model="away.to" type="date" :aria-invalid="invalid"
        /></UiField>
        <UiField
          v-if="away.kind === 'unavailable'"
          v-slot="{ id, invalid }"
          :label="t('Hours still free')"
          :error="awayErrors.hours"
          ><UiInput :id="id" v-model="away.hours" inputmode="decimal" :aria-invalid="invalid"
        /></UiField>
        <span v-else class="hidden sm:block" />
        <UiButton type="submit" class="sm:mt-5" :loading="actions.addException.isPending.value">{{
          t('Add')
        }}</UiButton>
      </form>
      <p class="text-xs text-subtle">
        {{ t('Others in the workspace see the dates and the kind. No reason is asked for or stored.') }}
      </p>
    </section>

    <section class="flex flex-col gap-2 rounded-xl bg-surface p-3 shadow-card sm:p-4" aria-labelledby="holiday-heading">
      <h2 id="holiday-heading" class="font-semibold">{{ t('Workspace holidays') }}</h2>
      <p v-if="!holidays.length" class="text-xs text-subtle">
        {{ t('None from {period} onward.', { period: title }) }}
      </p>
      <ul v-else class="flex flex-col gap-1">
        <li v-for="h in holidays.slice(0, HOLIDAYS_SHOWN)" :key="h.id" class="flex items-center gap-2 text-xs">
          <span class="min-w-0 flex-1 wrap-anywhere"
            ><span class="font-medium tabular-nums">{{ formatDate(h.day, dateStyle) }}</span> · {{ h.name }}</span
          >
          <UiButton
            v-if="data.can_configure"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Remove holiday {name}', { name: h.name })"
            @click="actions.removeHoliday.mutate(h.id)"
            ><Trash2
          /></UiButton>
        </li>
      </ul>
      <p v-if="holidays.length > HOLIDAYS_SHOWN" class="text-xs text-subtle">
        {{ t('Showing {shown} of {total}.', { shown: HOLIDAYS_SHOWN, total: holidays.length }) }}
      </p>
      <form
        v-if="data.can_configure"
        class="grid items-start gap-2 sm:grid-cols-[10rem_1fr_auto]"
        :aria-label="t('Add holiday')"
        @submit.prevent="addHoliday"
      >
        <UiField v-slot="{ id, invalid }" :label="t('Date')" :error="holidayErrors.day"
          ><UiInput :id="id" v-model="holiday.day" type="date" :aria-invalid="invalid"
        /></UiField>
        <UiField v-slot="{ id, invalid }" :label="t('Name')" :error="holidayErrors.name"
          ><UiInput :id="id" v-model="holiday.name" maxlength="80" :aria-invalid="invalid"
        /></UiField>
        <UiButton type="submit" class="sm:mt-5" :loading="actions.addHoliday.isPending.value">{{
          t('Add holiday')
        }}</UiButton>
      </form>
    </section>
  </template>
</template>
