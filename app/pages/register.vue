<script setup lang="ts">
import { MailCheck } from '@lucide/vue'
import { fieldErrors, registerSchema } from '#shared/schemas'
import { t } from '#shared/utils/i18n'
import { safeRedirect } from '#shared/utils/redirect'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Create account') })
const db = useDb()
const route = useRoute()
const user = useSupabaseUser()
const form = reactive({ fullName: '', email: '', password: '' })
const errors = ref<Record<string, string>>({})
const failure = ref('')
const pending = ref(false)
const sentTo = ref('')

watch(
  user,
  (value) => {
    if (value) void navigateTo(safeRedirect(route.query.next), { replace: true })
  },
  { immediate: true },
)

async function submit() {
  const parsed = registerSchema.safeParse(form)
  errors.value = parsed.success ? {} : fieldErrors(parsed.error)
  if (!parsed.success) return
  pending.value = true
  failure.value = ''
  const { data, error } = await db.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${window.location.origin}/confirm?next=${encodeURIComponent(safeRedirect(route.query.next))}`,
    },
  })
  pending.value = false
  if (error) failure.value = toMessage(error)
  else if (!data.session) sentTo.value = parsed.data.email
}
</script>

<template>
  <div v-if="sentTo" class="text-center">
    <MailCheck class="mx-auto mb-2 size-6 text-primary" aria-hidden="true" />
    <h1 class="text-base font-semibold">{{ t('Check your inbox') }}</h1>
    <p class="mt-1 text-muted">
      {{ t('We sent a confirmation link to') }} <strong class="text-foreground">{{ sentTo }}</strong>{{
        t('. Open it to finish creating your account.')
      }}
    </p>
    <UiButton class="mt-4" variant="ghost" @click="sentTo = ''">{{ t('Use a different email') }}</UiButton>
  </div>
  <div v-else>
    <h1 class="mb-4 text-center text-base font-semibold">{{ t('Create your account') }}</h1>
    <OAuthButtons />
    <form class="flex flex-col gap-3" novalidate @submit.prevent="submit">
      <UiField v-slot="{ id, invalid, described }" :label="t('Full name')" :error="errors.fullName">
        <UiInput
          :id="id"
          v-model="form.fullName"
          autocomplete="name"
          :aria-invalid="invalid"
          :aria-describedby="described"
        />
      </UiField>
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
      <UiField
        v-slot="{ id, invalid, described }"
        :label="t('Password')"
        :error="errors.password"
        :hint="t('At least 10 characters with a letter and a number.')"
      >
        <UiInput
          :id="id"
          v-model="form.password"
          type="password"
          autocomplete="new-password"
          :aria-invalid="invalid"
          :aria-describedby="described"
        />
      </UiField>
      <p v-if="failure" role="alert" class="text-xs text-destructive">{{ failure }}</p>
      <UiButton type="submit" variant="primary" size="lg" :loading="pending">{{ t('Create account') }}</UiButton>
    </form>
    <p class="mt-4 text-center text-xs text-muted">
      {{ t('Already have an account?') }}
      <NuxtLink :to="{ path: '/login', query: route.query }" class="font-medium text-primary hover:underline">{{
        t('Sign in')
      }}</NuxtLink>
    </p>
  </div>
</template>
