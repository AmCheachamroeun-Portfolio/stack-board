<script setup lang="ts">
import { t } from '#shared/utils/i18n'

// A real route, so an unknown address is an ordinary page rather than a startup error in the console.
definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Page not found') })
</script>

<template>
  <div class="flex flex-col items-center gap-3 text-center">
    <h1 class="text-base font-semibold">{{ t('This page does not exist') }}</h1>
    <p class="text-muted">{{ t('The link may be old, or the item was moved or deleted.') }}</p>
    <UiButton variant="primary" as-child
      ><NuxtLink to="/">{{ t('Back to Home') }}</NuxtLink></UiButton
    >
  </div>
</template>
