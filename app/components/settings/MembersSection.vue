<script setup lang="ts">
import { Copy, Crown, LogOut, UserMinus } from '@lucide/vue'
import { formatDistanceToNowStrict, isPast, parseISO } from 'date-fns'
import { toast } from 'vue-sonner'
import { ROLE_LABELS, type Role } from '#shared/constants'
import { fieldErrors, invitationSchema } from '#shared/schemas'
import type { Member, Workspace } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { assignableRoles, canChangeRole, canRemoveMember, isAdmin } from '#shared/utils/permissions'
import { useInvitations, useMembers, useWorkspaceActions } from '~/features/workspaces/queries'

const props = defineProps<{ workspace: Workspace }>()
const id = computed(() => props.workspace.id)
const userId = useUserId()
const members = useMembers(id)
const admin = computed(() => isAdmin(props.workspace.role))
const invitations = useInvitations(id, admin)
const actions = useWorkspaceActions()
const { confirm } = useConfirm()

const form = reactive({ email: '', role: 'member' as Role })
const error = ref('')
const issued = ref<{ link: string; emailed: boolean; email: string } | null>(null)
async function invite() {
  const parsed = invitationSchema.safeParse({ workspaceId: id.value, ...form })
  error.value = parsed.success ? '' : Object.values(fieldErrors(parsed.error))[0]!
  if (!parsed.success) return
  issued.value = await actions.invite.mutateAsync(parsed.data)
  form.email = ''
}
async function copy(text: string) {
  await navigator.clipboard.writeText(text)
  toast.success(t('Invitation link copied'))
}
async function remove(member: Member) {
  const self = member.user_id === userId.value
  const ok = await confirm({
    title: self ? t('Leave {name}?', { name: props.workspace.name }) : t('Remove {name}?', { name: member.full_name }),
    description: self
      ? t('You lose access to its projects until invited again.')
      : t('They lose access immediately and are unassigned from tasks.'),
    confirmLabel: self ? t('Leave') : t('Remove'),
    destructive: true,
  })
  if (!ok) return
  await actions.removeMember.mutateAsync({ workspace: id.value, user: member.user_id })
  if (self) window.location.assign('/')
}
async function transfer(member: Member) {
  const ok = await confirm({
    title: t('Make {name} the owner?', { name: member.full_name }),
    description: t('You become an admin and only the new owner can transfer it back.'),
    confirmLabel: t('Transfer ownership'),
    destructive: true,
    requireText: props.workspace.name,
  })
  if (ok) {
    await actions.transfer.mutateAsync({ workspace: id.value, user: member.user_id })
    toast.success(t('Ownership transferred'))
  }
}
const card = 'rounded-xl bg-surface p-4 shadow-card'
</script>

<template>
  <div class="flex flex-col gap-3">
    <section v-if="admin && !workspace.archived_at" :class="card">
      <h2 class="font-semibold">{{ t('Invite someone') }}</h2>
      <form class="mt-2 flex flex-wrap items-start gap-2" novalidate @submit.prevent="invite">
        <div class="min-w-52 flex-1">
          <UiInput
            v-model="form.email"
            type="email"
            placeholder="name@example.com"
            :aria-label="t('Email address to invite')"
            :aria-invalid="!!error || undefined"
          />
          <p v-if="error" class="mt-1 text-xs text-destructive" role="alert">{{ error }}</p>
        </div>
        <UiSelect v-model="form.role" class="w-28" :aria-label="t('Role')"
          ><option v-for="r in assignableRoles(workspace.role)" :key="r" :value="r">
            {{ t(ROLE_LABELS[r]) }}
          </option></UiSelect
        >
        <UiButton type="submit" variant="primary" :loading="actions.invite.isPending.value">{{ t('Invite') }}</UiButton>
      </form>
      <div v-if="issued" class="mt-3 rounded-lg bg-primary-soft p-2.5 text-xs" role="status">
        <p>
          {{
            issued.emailed
              ? t('An email was sent to {email}. You can also share this link:', { email: issued.email })
              : t('No email was sent. Share this link with {email} yourself:', { email: issued.email })
          }}
        </p>
        <div class="mt-1.5 flex gap-2">
          <UiInput
            :model-value="issued.link"
            readonly
            class="h-7 font-mono text-[0.6875rem]"
            :aria-label="t('Invitation link')"
            @focus="($event.target as HTMLInputElement).select()"
          /><UiButton size="sm" @click="copy(issued.link)"><Copy />{{ t('Copy') }}</UiButton>
        </div>
        <p class="mt-1 text-muted">
          {{ t('It works once, only for that address, and expires in 7 days. It is not shown again.') }}
        </p>
      </div>
    </section>

    <section :class="card">
      <h2 class="font-semibold">{{ t('Members') }}</h2>
      <ErrorState v-if="members.error.value" :error="members.error.value" @retry="members.refetch()" />
      <UiSkeleton v-else-if="!members.data.value" class="mt-2 h-24" />
      <ul v-else class="mt-1">
        <li
          v-for="m in members.data.value"
          :key="m.user_id"
          class="flex flex-wrap items-center gap-2 border-t py-2 first:border-t-0"
        >
          <UserAvatar :name="m.full_name" :path="m.avatar_path" :size="28" />
          <div class="min-w-0 flex-1">
            <p class="truncate font-medium">
              {{ m.full_name
              }}<span v-if="m.user_id === userId" class="font-normal text-subtle"> {{ t('(you)') }}</span>
            </p>
            <p class="truncate text-xs text-muted">{{ m.email }}</p>
          </div>
          <UiSelect
            v-if="canChangeRole(workspace.role, m.role, m.user_id === userId)"
            :model-value="m.role"
            class="w-28"
            :aria-label="t('Role of {name}', { name: m.full_name })"
            :disabled="actions.changeRole.isPending.value"
            @update:model-value="actions.changeRole.mutate({ workspace: id, user: m.user_id, role: $event as Role })"
            ><option v-for="r in assignableRoles(workspace.role)" :key="r" :value="r">
              {{ t(ROLE_LABELS[r]) }}
            </option></UiSelect
          >
          <span v-else class="w-28 text-xs text-muted">{{ t(ROLE_LABELS[m.role]) }}</span>
          <UiButton
            v-if="workspace.role === 'owner' && !workspace.is_personal && m.user_id !== userId"
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Transfer ownership to {name}', { name: m.full_name })"
            :title="t('Transfer ownership')"
            @click="transfer(m)"
            ><Crown
          /></UiButton>
          <UiButton
            v-if="canRemoveMember(workspace.role, m.role, m.user_id === userId)"
            variant="ghost"
            size="icon-sm"
            :aria-label="m.user_id === userId ? t('Leave workspace') : t('Remove {name}', { name: m.full_name })"
            :title="m.user_id === userId ? t('Leave workspace') : t('Remove')"
            @click="remove(m)"
            ><component :is="m.user_id === userId ? LogOut : UserMinus"
          /></UiButton>
        </li>
      </ul>
    </section>

    <section v-if="admin && invitations.data.value?.length" :class="card">
      <h2 class="font-semibold">{{ t('Pending invitations') }}</h2>
      <ul class="mt-1">
        <li
          v-for="i in invitations.data.value"
          :key="i.id"
          class="flex items-center gap-2 border-t py-2 first:border-t-0"
        >
          <span class="min-w-0 flex-1 truncate">{{ i.email }}</span>
          <span class="text-xs text-muted">{{ t(ROLE_LABELS[i.role]) }}</span>
          <span class="text-xs text-subtle">{{
            isPast(parseISO(i.expires_at))
              ? t('Expired')
              : t('expires in {time}', { time: formatDistanceToNowStrict(parseISO(i.expires_at)) })
          }}</span>
          <UiButton variant="ghost" size="sm" @click="actions.revoke.mutate(i.id)">{{ t('Revoke') }}</UiButton>
        </li>
      </ul>
      <p class="mt-1 text-[0.6875rem] text-subtle">
        {{ t('Lost a link? Invite the same address again; the old link stops working.') }}
      </p>
    </section>
  </div>
</template>
