<script setup lang="ts">
import { toDateKey } from '#shared/utils/dates'
import { durationError, formatDuration, parseDuration } from '#shared/utils/time'
import type { EntryInput } from '~/features/time/queries'

const props = defineProps<{ initial?: EntryInput; saving?: boolean; label: string }>()
const emit = defineEmits<{ save: [value: EntryInput]; cancel: [] }>()
const today = toDateKey(new Date())
const form = reactive({
  date: props.initial?.work_date ?? today,
  duration: props.initial ? formatDuration(props.initial.duration_seconds) : '',
  description: props.initial?.description ?? '',
})
const error = ref('')
watch(
  () => form.duration,
  () => (error.value = ''),
)
function submit() {
  // An unchanged duration keeps its seconds, which the shortened wording would otherwise drop.
  const unchanged = props.initial && form.duration === formatDuration(props.initial.duration_seconds)
  const seconds = unchanged ? props.initial!.duration_seconds : parseDuration(form.duration)
  error.value = unchanged ? '' : durationError(seconds)
  if (error.value) return
  emit('save', { work_date: form.date || today, duration_seconds: seconds!, description: form.description.trim() })
}
</script>

<template>
  <form
    class="flex flex-col gap-2 rounded-lg border bg-sunken p-2.5"
    :aria-label="label"
    novalidate
    @submit.prevent="submit"
    @keydown.esc.stop.prevent="emit('cancel')"
  >
    <div class="grid grid-cols-2 gap-2">
      <UiField label="Time spent" :error="error">
        <template #default="{ id, invalid, described }">
          <UiInput
            :id="id"
            v-model="form.duration"
            autofocus
            autocomplete="off"
            placeholder="1h 30m"
            :aria-invalid="invalid"
            :aria-describedby="described"
          />
        </template>
      </UiField>
      <UiField v-slot="{ id }" label="Date"><UiInput :id="id" v-model="form.date" type="date" :max="today" /></UiField>
    </div>
    <UiField v-slot="{ id }" label="Note (optional)"
      ><UiInput :id="id" v-model="form.description" maxlength="500" autocomplete="off"
    /></UiField>
    <div class="flex justify-end gap-1.5">
      <UiButton size="sm" variant="ghost" @click="emit('cancel')">Cancel</UiButton>
      <UiButton type="submit" size="sm" variant="primary" :loading="saving">Save time</UiButton>
    </div>
  </form>
</template>
