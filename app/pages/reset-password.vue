<script setup lang="ts">
import { toast } from 'vue-sonner'
import { passwordSchema } from '#shared/schemas'

definePageMeta({ layout: 'auth' })
useHead({ title: 'Choose a new password' })
const db = useDb()
const password = ref('')
const error = ref('')
const pending = ref(false)

async function submit() {
  const parsed = passwordSchema.safeParse(password.value)
  if (!parsed.success) return void (error.value = parsed.error.issues[0]!.message)
  pending.value = true
  const result = await db.auth.updateUser({ password: parsed.data })
  pending.value = false
  if (result.error) return void (error.value = toMessage(result.error))
  toast.success('Password updated')
  await navigateTo('/', { replace: true })
}
</script>

<template>
  <form class="flex flex-col gap-3" novalidate @submit.prevent="submit">
    <h1 class="text-center text-base font-semibold">Choose a new password</h1>
    <UiField
      v-slot="{ id, invalid, described }"
      label="New password"
      :error="error"
      hint="At least 10 characters with a letter and a number."
    >
      <UiInput
        :id="id"
        v-model="password"
        type="password"
        autocomplete="new-password"
        :aria-invalid="invalid"
        :aria-describedby="described"
      />
    </UiField>
    <UiButton type="submit" variant="primary" size="lg" :loading="pending">Update password</UiButton>
  </form>
</template>
