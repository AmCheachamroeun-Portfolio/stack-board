<script setup lang="ts">
/** The frame every home widget sits in. */
defineProps<{ title: string }>()
const id = useId()
</script>

<template>
  <section :aria-labelledby="id" class="min-w-0 overflow-hidden rounded-xl bg-surface shadow-card">
    <header class="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
      <h2 :id="id" class="font-semibold">{{ title }}</h2>
      <slot name="header" />
    </header>
    <slot />
  </section>
</template>
