<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import { t } from '#shared/utils/i18n'

defineProps<{ error: unknown }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <EmptyState :icon="TriangleAlert" :title="t('This could not be loaded')" :description="toMessage(error)" role="alert">
    <div class="flex flex-wrap justify-center gap-2">
      <UiButton @click="$emit('retry')">{{ t('Try again') }}</UiButton>
      <slot />
    </div>
  </EmptyState>
</template>
