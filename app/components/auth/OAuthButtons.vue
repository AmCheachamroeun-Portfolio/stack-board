<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { Github } from '~/utils/brandIcons'
import { toast } from 'vue-sonner'
import { useAuthProviders, type OAuthProvider } from '~/features/auth/useAuthProviders'
import { safeRedirect } from '#shared/utils/redirect'

const db = useDb()
const route = useRoute()
const { data: providers } = useAuthProviders()
const pending = ref<OAuthProvider | null>(null)

async function signIn(provider: OAuthProvider) {
  pending.value = provider
  const next = safeRedirect(route.query.next)
  const { error } = await db.auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${window.location.origin}/confirm?next=${encodeURIComponent(next)}` },
  })
  if (error) {
    pending.value = null
    toast.error(toMessage(error))
  }
}
</script>

<template>
  <div v-if="providers?.length" class="mb-4 flex flex-col gap-2">
    <UiButton
      v-for="provider in providers"
      :key="provider"
      size="lg"
      :loading="pending === provider"
      @click="signIn(provider)"
    >
      <Github v-if="provider === 'github'" />
      <span v-else aria-hidden="true" class="font-semibold">G</span>
      {{ t('Continue with {provider}', { provider: provider === 'github' ? 'GitHub' : 'Google' }) }}
    </UiButton>
    <div class="mt-2 flex items-center gap-3 text-[0.6875rem] text-subtle">
      <span class="h-px flex-1 bg-border" />{{ t('or with email') }}<span class="h-px flex-1 bg-border" />
    </div>
  </div>
</template>
