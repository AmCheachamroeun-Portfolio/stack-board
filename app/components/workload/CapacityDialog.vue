<script setup lang="ts">
import { Trash2 } from '@lucide/vue'
import { allocationSchema, availabilitySchema, capacitySchema, fieldErrors } from '#shared/schemas'
import type { AvailabilityKind, Workload } from '#shared/types/workload'
import { formatDate } from '#shared/utils/dates'
import { t, intlLocale } from '#shared/utils/i18n'
import { exceptionText, hoursText } from '#shared/utils/workload'
import { useCapacityActions } from '~/features/workload/queries'

const props = defineProps<{ data: Workload; workspaceId: string; projectId: string | null; person: string | null }>()
const emit = defineEmits<{ close: [] }>()
const actions = useCapacityActions(computed(() => props.workspaceId))
const { dateStyle } = usePrefs()

const WEEKDAYS = [t('Monday'), t('Tuesday'), t('Wednesday'), t('Thursday'), t('Friday'), t('Saturday'), t('Sunday')]
const toggled = (days: number[], day: number) =>
  days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort((a, b) => a - b)
// 1 January 2024 was a Monday. Cutting a translated name would break Khmer syllables.
const shortDay = new Intl.DateTimeFormat(intlLocale(), { weekday: 'short', timeZone: 'UTC' })
const dayNames = (days: number[]) => days.map((d) => shortDay.format(new Date(Date.UTC(2024, 0, d)))).join(', ')

// Workspace default. The dialog is mounted when opened, so starting values are read once.
const base = reactive({ hours: String(props.data.default.weekly_hours), days: [...props.data.default.working_days] })
const baseErrors = ref<Record<string, string>>({})
async function saveDefault() {
  const parsed = capacitySchema.safeParse(base)
  baseErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (parsed.success) await actions.setDefault.mutateAsync(parsed.data).catch(() => {})
}

// One person.
const personId = ref(props.person ?? props.data.members[0]?.user_id ?? '')
const member = computed(() => props.data.members.find((m) => m.user_id === personId.value))
const own = reactive({ hours: '', customDays: false, days: [] as number[], percent: '' })
const away = reactive({ kind: 'adjustment' as AvailabilityKind, from: '', to: '', hours: '0' })
/** Kinds arrived with team availability; before it, every entry is a plain change of hours. */
const kinds = computed(() => !!props.data.holidays)
const ownErrors = ref<Record<string, string>>({})
const shareErrors = ref<Record<string, string>>({})
const awayErrors = ref<Record<string, string>>({})
watch(
  personId,
  () => {
    const m = member.value
    own.hours = m?.weekly_hours === null || m === undefined ? '' : String(Number(m.weekly_hours))
    own.customDays = !!m?.working_days
    own.days = [...(m?.working_days ?? props.data.default.working_days)]
    own.percent = m?.allocation === null || m === undefined ? '' : String(m.allocation)
    Object.assign(away, { from: '', to: '', hours: '0' })
    ownErrors.value = shareErrors.value = awayErrors.value = {}
  },
  { immediate: true },
)

async function savePerson() {
  const days = own.customDays ? own.days : null
  const blank = String(own.hours).trim() === ''
  const parsed = capacitySchema.safeParse({
    hours: blank ? props.data.default.weekly_hours : own.hours,
    days: days ?? props.data.default.working_days,
  })
  ownErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  await actions.setMember
    .mutateAsync({ userId: personId.value, hours: blank ? null : parsed.data.hours, days })
    .catch(() => {})
}
async function saveShare() {
  let percent: number | null = null
  if (String(own.percent).trim() !== '') {
    const parsed = allocationSchema.safeParse(own)
    shareErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
    if (!parsed.success) return
    percent = parsed.data.percent
  } else shareErrors.value = {}
  await actions.setAllocation
    .mutateAsync({ projectId: props.projectId!, userId: personId.value, percent })
    .catch(() => {})
}
const exceptions = computed(() => props.data.exceptions.filter((e) => e.user_id === personId.value))
async function addAway() {
  const parsed = availabilitySchema.safeParse({ ...away, hours: away.kind === 'leave' ? '0' : away.hours })
  awayErrors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  try {
    await actions.addException.mutateAsync({
      userId: personId.value,
      kind: kinds.value ? away.kind : undefined,
      ...parsed.data,
    })
    Object.assign(away, { from: '', to: '', hours: '0' })
  } catch {
    // The toast explains; the fields keep what was typed.
  }
}
const heading = 'text-xs font-semibold'
</script>

<template>
  <UiDialog
    :open="true"
    wide
    :title="t('Capacity settings')"
    :description="t('Hours people have for work. Each part is saved on its own.')"
    @update:open="emit('close')"
  >
    <div class="flex flex-col gap-5">
      <form
        v-if="data.can_configure"
        class="flex flex-col gap-2"
        :aria-label="t('Workspace default')"
        @submit.prevent="saveDefault"
      >
        <h3 :class="heading">{{ t('Workspace default') }}</h3>
        <UiField v-slot="{ id, invalid }" :label="t('Hours per week')" :error="baseErrors.hours"
          ><UiInput :id="id" v-model="base.hours" inputmode="decimal" class="w-32" :aria-invalid="invalid"
        /></UiField>
        <fieldset class="flex flex-wrap gap-x-3 gap-y-1">
          <legend class="mb-1 text-xs font-medium text-muted">{{ t('Working days') }}</legend>
          <label v-for="(name, i) in WEEKDAYS" :key="name" class="flex items-center gap-1.5 text-xs">
            <UiCheckbox
              :model-value="base.days.includes(i + 1)"
              :label="name"
              @update:model-value="base.days = toggled(base.days, i + 1)"
            />{{ name.slice(0, 3) }}
          </label>
        </fieldset>
        <p v-if="baseErrors.days" class="text-xs text-destructive" role="alert">{{ baseErrors.days }}</p>
        <UiButton type="submit" size="sm" class="self-start" :loading="actions.setDefault.isPending.value">{{
          t('Save default')
        }}</UiButton>
      </form>

      <UiField v-slot="{ id }" :label="t('Person')"
        ><UiSelect :id="id" v-model="personId" class="max-w-64"
          ><option v-for="m in data.members" :key="m.user_id" :value="m.user_id">{{ m.full_name }}</option></UiSelect
        ></UiField
      >

      <template v-if="member">
        <form
          v-if="data.can_configure"
          class="flex flex-col gap-2"
          :aria-label="t('Personal capacity')"
          @submit.prevent="savePerson"
        >
          <h3 :class="heading">{{ t('Hours and days') }}</h3>
          <UiField
            v-slot="{ id, invalid }"
            :label="t('Own hours per week')"
            :hint="
              t('Leave empty to use the default of {hours}.', { hours: hoursText(Number(data.default.weekly_hours)) })
            "
            :error="ownErrors.hours"
            ><UiInput :id="id" v-model="own.hours" inputmode="decimal" class="w-32" :aria-invalid="invalid"
          /></UiField>
          <label class="flex items-center gap-1.5 text-xs">
            <UiCheckbox
              :model-value="own.customDays"
              :label="t('Own working days')"
              @update:model-value="own.customDays = $event === true"
            />{{ t('Own working days') }}
            <span v-if="!own.customDays" class="text-subtle">{{
              t('(now {days})', { days: dayNames(data.default.working_days) })
            }}</span>
          </label>
          <fieldset v-if="own.customDays" class="flex flex-wrap gap-x-3 gap-y-1">
            <legend class="sr-only">{{ t('Their working days') }}</legend>
            <label v-for="(name, i) in WEEKDAYS" :key="name" class="flex items-center gap-1.5 text-xs">
              <UiCheckbox
                :model-value="own.days.includes(i + 1)"
                :label="name"
                @update:model-value="own.days = toggled(own.days, i + 1)"
              />{{ name.slice(0, 3) }}
            </label>
          </fieldset>
          <p v-if="ownErrors.days" class="text-xs text-destructive" role="alert">{{ ownErrors.days }}</p>
          <UiButton type="submit" size="sm" class="self-start" :loading="actions.setMember.isPending.value">{{
            t('Save hours')
          }}</UiButton>
        </form>

        <form
          v-if="data.can_allocate && projectId"
          class="flex flex-col gap-2"
          :aria-label="t('Project share')"
          @submit.prevent="saveShare"
        >
          <h3 :class="heading">{{ t('Share for this project') }}</h3>
          <UiField
            v-slot="{ id, invalid }"
            :label="t('Percent of their time')"
            :hint="t('Leave empty to compare this project\'s work with all of their time.')"
            :error="shareErrors.percent"
            ><UiInput :id="id" v-model="own.percent" inputmode="numeric" class="w-32" :aria-invalid="invalid"
          /></UiField>
          <p v-if="(member.allocated_total ?? 0) > 100" class="text-xs text-warning">
            {{ t('Their shares across projects add up to {percent}%.', { percent: member.allocated_total ?? 0 }) }}
          </p>
          <UiButton type="submit" size="sm" class="self-start" :loading="actions.setAllocation.isPending.value">{{
            t('Save share')
          }}</UiButton>
        </form>

        <section v-if="data.can_configure" class="flex flex-col gap-2" aria-labelledby="away-heading">
          <h3 id="away-heading" :class="heading">{{ t('Days with different hours') }}</h3>
          <p v-if="!exceptions.length" class="text-xs text-subtle">{{ t('None current or coming.') }}</p>
          <ul v-else class="flex flex-col gap-1">
            <li v-for="e in exceptions" :key="e.id" class="flex items-center gap-2 text-xs">
              <span class="min-w-0 flex-1 tabular-nums">{{
                t('{from} to {to}: {detail}', {
                  from: formatDate(e.start_date, dateStyle),
                  to: formatDate(e.end_date, dateStyle),
                  detail: exceptionText(e),
                })
              }}</span>
              <UiButton
                variant="ghost"
                size="icon-sm"
                :aria-label="
                  t('Remove {from} to {to}', {
                    from: formatDate(e.start_date, dateStyle),
                    to: formatDate(e.end_date, dateStyle),
                  })
                "
                @click="actions.removeException.mutate(e.id)"
                ><Trash2
              /></UiButton>
            </li>
          </ul>
          <form
            class="grid items-start gap-2 sm:grid-cols-[1fr_1fr_7rem_auto]"
            :aria-label="t('Add days')"
            @submit.prevent="addAway"
          >
            <UiField v-if="kinds" v-slot="{ id }" :label="t('Kind')" class="sm:col-span-4"
              ><UiSelect :id="id" v-model="away.kind" class="max-w-64"
                ><option value="adjustment">{{ t('Different hours') }}</option>
                <option value="leave">{{ t('Leave') }}</option>
                <option value="unavailable">{{ t('Unavailable') }}</option></UiSelect
              ></UiField
            >
            <UiField v-slot="{ id, invalid }" :label="t('First day')" :error="awayErrors.from"
              ><UiInput :id="id" v-model="away.from" type="date" :aria-invalid="invalid"
            /></UiField>
            <UiField v-slot="{ id, invalid }" :label="t('Last day')" :error="awayErrors.to"
              ><UiInput :id="id" v-model="away.to" type="date" :aria-invalid="invalid"
            /></UiField>
            <UiField v-slot="{ id, invalid }" :label="t('Hours a day')" :error="awayErrors.hours"
              ><UiInput
                :id="id"
                :model-value="away.kind === 'leave' ? '0' : away.hours"
                :disabled="away.kind === 'leave'"
                inputmode="decimal"
                :aria-invalid="invalid"
                @update:model-value="away.hours = String($event)"
            /></UiField>
            <UiButton type="submit" class="sm:mt-5" :loading="actions.addException.isPending.value">{{
              t('Add')
            }}</UiButton>
          </form>
          <p class="text-xs text-subtle">
            {{ t('0 means away. Only working days are affected. No reason is recorded.') }}
          </p>
        </section>
      </template>
    </div>
    <template #footer
      ><UiButton variant="ghost" @click="emit('close')">{{ t('Done') }}</UiButton></template
    >
  </UiDialog>
</template>
