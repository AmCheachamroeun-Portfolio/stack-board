<script setup lang="ts">
import type { NuxtError } from '#app'
import { t } from '#shared/utils/i18n'

const props = defineProps<{ error: NuxtError }>()
const missing = computed(() => props.error.status === 404)
useHead({ title: () => `${missing.value ? t('Page not found') : t('Error')} · StackBoard` })
</script>

<template>
  <main class="flex min-h-full flex-col items-center justify-center gap-3 px-6 text-center">
    <StackLogo :size="40" />
    <h1 class="text-lg font-semibold">{{ missing ? t('This page does not exist') : t('StackBoard hit a problem') }}</h1>
    <p class="max-w-sm text-muted">
      {{
        missing
          ? t('The link may be old, or the item was moved or deleted.')
          : t('Your data is safe. Return home and try again.')
      }}
    </p>
    <UiButton variant="primary" @click="clearError({ redirect: '/' })">{{ t('Back to Home') }}</UiButton>
  </main>
</template>
