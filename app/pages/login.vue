<script setup lang="ts">
import { fieldErrors, loginSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { useAfterSignIn } from '~/features/auth/useAuthProviders'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Sign in') })
const db = useDb()
const done = useAfterSignIn()
const user = useSupabaseUser()
const route = useRoute()
const form = reactive({ email: '', password: '' })
const errors = ref<Record<string, string>>({})
const failure = ref('')
const pending = ref(false)

watch(
  user,
  (value) => {
    if (value) void done()
  },
  { immediate: true },
)

async function submit() {
  const parsed = loginSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  pending.value = true
  failure.value = ''
  const { error } = await db.auth.signInWithPassword(parsed.data)
  pending.value = false
  if (error)
    failure.value =
      error.code === 'email_not_confirmed'
        ? t('Confirm your email address first. Check your inbox for the link.')
        : toMessage(error)
}
</script>

<template>
  <div>
    <h1 class="mb-4 text-center text-base font-semibold">{{ t('Sign in to your workspace') }}</h1>
    <p v-if="route.query.reason === 'session'" role="status" class="mb-3 text-center text-xs text-warning">
      {{ t('Your session ended. Sign in again to continue where you left off.') }}
    </p>
    <OAuthButtons />
    <form class="flex flex-col gap-3" novalidate @submit.prevent="submit">
      <UiField v-slot="{ id, invalid, described }" :label="t('Email')" :error="errors.email">
        <UiInput
          :id="id"
          v-model="form.email"
          type="email"
          autocomplete="email"
          :aria-invalid="invalid"
          :aria-describedby="described"
        />
      </UiField>
      <UiField v-slot="{ id, invalid, described }" :label="t('Password')" :error="errors.password">
        <UiInput
          :id="id"
          v-model="form.password"
          type="password"
          autocomplete="current-password"
          :aria-invalid="invalid"
          :aria-describedby="described"
        />
      </UiField>
      <NuxtLink to="/forgot-password" class="self-end text-xs text-primary hover:underline">{{
        t('Forgot password?')
      }}</NuxtLink>
      <p v-if="failure" role="alert" class="text-xs text-destructive">{{ failure }}</p>
      <UiButton type="submit" variant="primary" size="lg" :loading="pending">{{ t('Sign in') }}</UiButton>
    </form>
    <p class="mt-4 text-center text-xs text-muted">
      {{ t('New to StackBoard?') }}
      <NuxtLink :to="{ path: '/register', query: route.query }" class="font-medium text-primary hover:underline">{{
        t('Create an account')
      }}</NuxtLink>
    </p>
  </div>
</template>
