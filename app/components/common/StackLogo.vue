<script setup lang="ts">
/**
 * Three offset translucent slabs: layers stacked in depth, and a card travelling across columns.
 * Their stagger traces an "S".
 */
withDefaults(defineProps<{ size?: number; wordmark?: boolean }>(), { size: 24, wordmark: false })
</script>

<template>
  <span class="inline-flex items-center gap-2">
    <svg
      :width="size"
      :height="size"
      viewBox="0 0 32 32"
      role="img"
      :aria-label="wordmark ? undefined : 'StackBoard'"
      :aria-hidden="wordmark || undefined"
    >
      <rect width="32" height="32" rx="8" fill="#16201e" />
      <rect x="11" y="6.5" width="15" height="7" rx="2.6" fill="#7fd6c2" />
      <rect x="7.5" y="12.5" width="17" height="7" rx="2.6" fill="#3aa892" fill-opacity=".92" />
      <rect x="6" y="18.5" width="15" height="7" rx="2.6" fill="#1f7a69" />
      <path
        d="M13 12.85h11.2M9.8 18.85h10.4"
        stroke="#fff"
        stroke-opacity=".45"
        stroke-width=".7"
        stroke-linecap="round"
      />
      <rect x=".5" y=".5" width="31" height="31" rx="7.5" fill="none" stroke="#fff" stroke-opacity=".12" />
    </svg>
    <span v-if="wordmark" class="font-semibold tracking-[-0.025em]" :style="{ fontSize: `${size * 0.66}px` }"
      >StackBoard</span
    >
  </span>
</template>
