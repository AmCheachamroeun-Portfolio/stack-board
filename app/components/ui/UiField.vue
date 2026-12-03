<script setup lang="ts">
defineProps<{ label: string; error?: string; hint?: string }>()
const id = useId()
</script>

<template>
  <div class="flex flex-col gap-1">
    <label :for="id" class="text-xs font-medium text-muted">{{ label }}</label>
    <slot :id="id" :described="error || hint ? `${id}-msg` : undefined" :invalid="!!error || undefined" />
    <p v-if="error" :id="`${id}-msg`" class="text-xs text-destructive" role="alert">{{ error }}</p>
    <p v-else-if="hint" :id="`${id}-msg`" class="text-xs text-subtle">{{ hint }}</p>
  </div>
</template>
