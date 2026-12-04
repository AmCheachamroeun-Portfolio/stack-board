<script setup lang="ts">
const props = defineProps<{
  /** `text` replaces the printed number when the bar length alone is not how people read the value. */
  rows: { id: string; label: string; value: number; text?: string; detail?: string }[]
  label: string
}>()
const peak = computed(() => props.rows.reduce((max, row) => Math.max(max, row.value), 1))
</script>

<template>
  <!-- Values are printed beside every bar, so the figure reads without colour or hover. -->
  <ul :aria-label="label" class="flex flex-col gap-2">
    <li
      v-for="row in rows"
      :key="row.id"
      class="grid grid-cols-[minmax(6rem,9rem)_1fr_auto] items-center gap-3 text-xs"
      :title="`${row.label}: ${row.text ?? row.value}${row.detail ? ` · ${row.detail}` : ''}`"
    >
      <span class="flex min-w-0 items-center gap-1.5"
        ><slot name="icon" :row="row" /><span class="truncate">{{ row.label }}</span></span
      >
      <span class="h-2.5" aria-hidden="true"
        ><span
          class="block h-full rounded-r-sm bg-(--viz-1)"
          :style="{ width: `${(row.value / peak) * 100}%` }"
      /></span>
      <span class="min-w-8 text-right tabular-nums"
        >{{ row.text ?? row.value }}<span v-if="row.detail" class="text-subtle"> · {{ row.detail }}</span></span
      >
    </li>
  </ul>
</template>
