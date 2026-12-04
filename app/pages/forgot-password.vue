<script setup lang="ts">
import { emailSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Reset password') })
const db = useDb()
const email = ref('')
const error = ref('')
const pending = ref(false)
const sent = ref(false)

async function submit() {
  const parsed = emailSchema.safeParse(email.value)
  if (!parsed.success) return void (error.value = t('Enter a valid email address'))
  pending.value = true
  const result = await db.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${window.location.origin}/confirm?next=/reset-password`,
  })
  pending.value = false
  if (result.error) error.value = toMessage(result.error)
  else sent.value = true
}
</script>

<template>
  <div>
    <h1 class="mb-1 text-center text-base font-semibold">{{ t('Reset your password') }}</h1>
    <p v-if="sent" role="status" class="text-center text-muted">
      {{ t('If an account exists for that address, a reset link is on its way.') }}
    </p>
    <form v-else class="mt-3 flex flex-col gap-3" novalidate @submit.prevent="submit">
      <UiField v-slot="{ id, invalid, described }" :label="t('Email')" :error="error">
        <UiInput
          :id="id"
          v-model="email"
          type="email"
          autocomplete="email"
          :aria-invalid="invalid"
          :aria-describedby="described"
        />
      </UiField>
      <UiButton type="submit" variant="primary" size="lg" :loading="pending">{{ t('Send reset link') }}</UiButton>
    </form>
    <p class="mt-4 text-center text-xs">
      <NuxtLink to="/login" class="text-primary hover:underline">{{ t('Back to sign in') }}</NuxtLink>
    </p>
  </div>
</template>
