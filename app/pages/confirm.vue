<script setup lang="ts">
import { LoaderCircle } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import { useAfterSignIn } from '~/features/auth/useAuthProviders'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Signing in') })
const user = useSupabaseUser()
const route = useRoute()
const done = useAfterSignIn()
const hash = new URLSearchParams(window.location.hash.slice(1))
const failure = ref(String(route.query.error_description ?? hash.get('error_description') ?? ''))

watch(
  user,
  (value) => {
    if (value && !failure.value) void done()
  },
  { immediate: true },
)
useTimeoutFn(() => {
  if (!user.value)
    failure.value ||= t('The link has expired or was opened in a different browser. Sign in or request a new link.')
}, 8000)
</script>

<template>
  <div class="text-center">
    <template v-if="failure">
      <h1 class="text-base font-semibold">{{ t('We could not sign you in') }}</h1>
      <p class="mt-1 text-muted" role="alert">{{ failure }}</p>
      <UiButton as-child variant="primary" class="mt-4"
        ><NuxtLink to="/login">{{ t('Back to sign in') }}</NuxtLink></UiButton
      >
    </template>
    <p v-else class="flex items-center justify-center gap-2 text-muted" role="status">
      <LoaderCircle class="size-4 animate-spin" aria-hidden="true" />{{ t('Signing you in…') }}
    </p>
  </div>
</template>
