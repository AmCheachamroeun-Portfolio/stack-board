<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'

defineProps<{ error: unknown }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <EmptyState :icon="TriangleAlert" title="This could not be loaded" :description="toMessage(error)" role="alert">
    <UiButton @click="$emit('retry')">Try again</UiButton>
  </EmptyState>
</template>
