<script setup lang="ts">
import { PROJECT_HEALTH, type ProjectHealth } from '#shared/constants'
import { t } from '#shared/utils/i18n'

/** A project's status as a person recorded it. Nothing is shown when none was set. */
const props = defineProps<{ health: ProjectHealth | null | undefined }>()
const entry = computed(() => PROJECT_HEALTH.find((h) => h.value === props.health))
const TONE: Record<ProjectHealth, string> = {
  on_track: 'bg-primary-soft text-primary',
  at_risk: 'bg-active text-warning',
  off_track: 'bg-active text-destructive',
  on_hold: 'bg-active text-muted',
  completed: 'bg-primary-soft text-primary',
}
</script>

<template>
  <span
    v-if="entry"
    class="shrink-0 rounded-sm px-1.5 text-[0.6875rem] font-semibold whitespace-nowrap"
    :class="TONE[entry.value]"
    :data-health="entry.value"
    ><span class="sr-only">{{ t('Status:') }} </span>{{ t(entry.label) }}</span
  >
</template>
