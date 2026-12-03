<script setup lang="ts">
import type { Component } from 'vue'

defineProps<{ icon?: Component; title: string; description?: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-1 px-6 py-10 text-center">
    <component :is="icon" v-if="icon" class="mb-1 size-5 text-subtle" :stroke-width="1.6" aria-hidden="true" />
    <p class="font-medium">{{ title }}</p>
    <p v-if="description" class="max-w-sm text-xs text-muted">{{ description }}</p>
    <div v-if="$slots.default" class="mt-3 flex gap-2"><slot /></div>
  </div>
</template>
