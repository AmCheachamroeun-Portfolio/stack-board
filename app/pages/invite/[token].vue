<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { ROLE_LABELS, type Role } from '#shared/constants'
import { t } from '#shared/utils/i18n'
import { useRespondInvitation } from '~/features/workspaces/queries'
import { queryKeys } from '~/features/queryKeys'

definePageMeta({ layout: 'auth' })
useHead({ title: () => t('Invitation') })
const route = useRoute()
const db = useDb()
const leaving = useLeaving()
const user = useSupabaseUser()
const token = String(route.params.token)
const here = `/invite/${token}`
const respond = useRespondInvitation()

const { data, isLoading, error, refetch } = useQuery({
  queryKey: queryKeys.invitation.of(token),
  queryFn: async () =>
    (await unwrap(db.rpc('get_invitation', { p_token: token }))) as {
      status: string
      role?: Role
      workspace?: string
      invited_by?: string
    } | null,
  enabled: () => !!user.value,
})

async function answer(accept: boolean) {
  await respond.mutateAsync({ accept, token })
  await navigateTo('/')
}
async function switchAccount() {
  leaving.value = true
  await db.auth.signOut()
  leaving.value = false
  await navigateTo({ path: '/login', query: { next: here } })
}
const problems: Record<string, string> = {
  accepted: t('This invitation has already been used.'),
  declined: t('This invitation was declined.'),
  revoked: t('This invitation was withdrawn.'),
  expired: t('This invitation has expired. Ask for a new one.'),
}
</script>

<template>
  <div class="text-center">
    <template v-if="!user">
      <h1 class="text-base font-semibold">{{ t('You have been invited to StackBoard') }}</h1>
      <p class="mt-1 text-muted">{{ t('Sign in with the email address that received the invitation.') }}</p>
      <div class="mt-4 flex justify-center gap-2">
        <UiButton as-child variant="primary"
          ><NuxtLink :to="{ path: '/login', query: { next: here } }">{{ t('Sign in') }}</NuxtLink></UiButton
        >
        <UiButton as-child
          ><NuxtLink :to="{ path: '/register', query: { next: here } }">{{ t('Create account') }}</NuxtLink></UiButton
        >
      </div>
    </template>
    <UiSkeleton v-else-if="isLoading" class="h-20" />
    <ErrorState v-else-if="error" :error="error" @retry="refetch()" />
    <template v-else-if="data?.status === 'pending'">
      <h1 class="text-base font-semibold">{{ t('Join {name}', { name: data.workspace ?? '' }) }}</h1>
      <p class="mt-1 text-muted">
        {{
          t('{who} invited you as {role}.', {
            who: data.invited_by ?? t('A teammate'),
            role: t(ROLE_LABELS[data.role!]),
          })
        }}
      </p>
      <div class="mt-4 flex justify-center gap-2">
        <UiButton variant="primary" :loading="respond.isPending.value" @click="answer(true)">{{
          t('Accept invitation')
        }}</UiButton>
        <UiButton variant="ghost" :disabled="respond.isPending.value" @click="answer(false)">{{
          t('Decline')
        }}</UiButton>
      </div>
    </template>
    <template v-else>
      <h1 class="text-base font-semibold">{{ t('Invitation unavailable') }}</h1>
      <p class="mt-1 text-muted">
        {{
          data?.status === 'wrong_account'
            ? t('This invitation belongs to a different email address.')
            : t(problems[data?.status ?? ''] ?? 'This invitation link is not valid.')
        }}
      </p>
      <div class="mt-4 flex justify-center gap-2">
        <UiButton v-if="data?.status === 'wrong_account'" variant="primary" @click="switchAccount">{{
          t('Switch account')
        }}</UiButton>
        <UiButton as-child variant="ghost"
          ><NuxtLink to="/">{{ t('Go to Home') }}</NuxtLink></UiButton
        >
      </div>
    </template>
  </div>
</template>
