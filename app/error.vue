<script setup lang="ts">
import type { NuxtError } from '#app'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.status === 404)
useHead({ title: () => (missing.value ? 'Page not found · StackBoard' : 'Error · StackBoard') })
</script>

<template>
  <main class="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center">
    <StackLogo :size="40" />
    <h1 class="text-lg font-semibold">{{ missing ? 'This page does not exist' : 'StackBoard hit a problem' }}</h1>
    <p class="max-w-sm text-muted">
      {{
        missing
          ? 'The link may be old, or the item was moved or deleted.'
          : 'Your data is safe. Return home and try again.'
      }}
    </p>
    <UiButton variant="primary" @click="clearError({ redirect: '/' })">Back to Home</UiButton>
  </main>
</template>
