<script setup lang="ts">
defineProps<{ value: number; label: string }>()
</script>

<template>
  <div
    role="progressbar"
    :aria-valuenow="value"
    aria-valuemin="0"
    aria-valuemax="100"
    :aria-label="label"
    class="h-1 overflow-hidden rounded-full bg-active"
  >
    <div class="h-full rounded-full bg-primary transition-[width] duration-300" :style="{ width: `${value}%` }" />
  </div>
</template>
