<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { PRIORITIES, type Priority } from '#shared/constants'

const props = withDefaults(defineProps<{ priority: Priority; showLabel?: boolean }>(), { showLabel: false })
const meta = computed(() => PRIORITIES.find((p) => p.value === props.priority)!)
</script>

<template>
  <span class="inline-flex items-center gap-1.5" :title="t(meta.label)">
    <!-- Shape carries the meaning; colour only reinforces it. -->
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <template v-if="priority === 'urgent'">
        <rect x="1" y="1" width="12" height="12" rx="3" fill="var(--c-red)" />
        <path d="M7 4v3.6M7 9.9v.1" stroke="var(--surface)" stroke-width="1.8" stroke-linecap="round" />
      </template>
      <template v-else-if="priority === 'none'">
        <path d="M2 7h2M6 7h2M10 7h2" stroke="var(--subtle-foreground)" stroke-width="1.6" stroke-linecap="round" />
      </template>
      <template v-else>
        <rect
          v-for="bar in 3"
          :key="bar"
          :x="bar * 4 - 3"
          :y="11 - bar * 3"
          width="2.6"
          :height="bar * 3 + 1"
          rx="1"
          :fill="
            bar <= meta.rank
              ? priority === 'high'
                ? 'var(--c-orange)'
                : 'var(--muted-foreground)'
              : 'var(--border-strong)'
          "
        />
      </template>
    </svg>
    <span v-if="showLabel">{{ t(meta.label) }}</span>
    <span v-else class="sr-only">{{ t('Priority: {priority}', { priority: t(meta.label) }) }}</span>
  </span>
</template>
