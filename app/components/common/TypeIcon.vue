<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { Bookmark, Bug, CircleCheck, Sparkles, TrendingUp, Zap } from '@lucide/vue'
import { TASK_TYPES, type TaskType } from '#shared/constants'

const props = defineProps<{ type: TaskType; showLabel?: boolean }>()
const map = {
  task: [CircleCheck, 'sky'],
  bug: [Bug, 'red'],
  story: [Bookmark, 'viridian'],
  feature: [Sparkles, 'violet'],
  epic: [Zap, 'amber'],
  improvement: [TrendingUp, 'slate'],
} as const
const label = computed(() => t(TASK_TYPES.find((type) => type.value === props.type)!.label))
</script>

<template>
  <span class="inline-flex items-center gap-1.5" :title="label">
    <component :is="map[type][0]" class="size-3.5" :style="{ color: colorVar(map[type][1]) }" aria-hidden="true" />
    <span v-if="showLabel">{{ label }}</span>
    <span v-else class="sr-only">{{ label }}</span>
  </span>
</template>
