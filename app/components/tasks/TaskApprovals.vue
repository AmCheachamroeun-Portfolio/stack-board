<script setup lang="ts">
import { Check, Clock, Stamp, Undo2, X } from '@lucide/vue'
import type { Approval, ApprovalStatus } from '#shared/types/approvals'
import type { TaskDetail } from '#shared/types/models'
import { APPROVAL_STATUS, approvalPowers } from '#shared/utils/approvals'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { useApprovalActions, useTaskApprovals } from '~/features/approvals/queries'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ task: TaskDetail }>()
const { board } = useProjectContext()
const userId = useUserId()
const { dateStyle, timeFormat } = usePrefs()
const { confirm } = useConfirm()
const query = useTaskApprovals(computed(() => props.task.id))
const actions = useApprovalActions(computed(() => props.task))
const missing = computed(() => isMissingFeature(query.error.value))
const list = computed(() => query.data.value ?? [])
const current = computed(() => list.value[0])
const earlier = computed(() => list.value.slice(1))
const editable = computed(() => board.value.can_edit && !props.task.archived_at)
const powers = (approval: Approval) =>
  approvalPowers(approval, userId.value ?? null, { canEdit: editable.value, canManage: board.value.can_manage })

const name = (id: string | null) => board.value.members.find((m) => m.user_id === id)?.full_name ?? t('Someone')
/** Anyone who can change the project, except the person asking. */
const candidates = computed(() => board.value.members.filter((m) => m.user_id !== userId.value && m.role !== 'viewer'))

const request = ref<{ approvers: string[]; note: string } | null>(null)
const requestError = ref('')
function ask() {
  requestError.value = ''
  // Asking again starts from the same people.
  const before = current.value?.approvers.map((a) => a.user_id) ?? []
  request.value = {
    approvers: candidates.value.filter((m) => before.includes(m.user_id)).map((m) => m.user_id),
    note: '',
  }
}
function toggle(id: string, on: boolean) {
  if (!request.value) return
  request.value.approvers = on ? [...request.value.approvers, id] : request.value.approvers.filter((x) => x !== id)
}
async function send() {
  const value = request.value
  if (!value) return
  requestError.value = !value.approvers.length
    ? t('Choose at least one approver.')
    : value.approvers.length > 10
      ? t('Choose 10 approvers or fewer.')
      : ''
  if (requestError.value) return
  try {
    await actions.request.mutateAsync({ approvers: value.approvers, note: value.note.trim() })
    request.value = null
  } catch {
    // The toast explains.
  }
}

const comment = ref('')
const decisionError = ref('')
async function decide(approval: Approval, approve: boolean) {
  decisionError.value = !approve && !comment.value.trim() ? t('Say why you are rejecting it.') : ''
  if (decisionError.value) return
  try {
    await actions.decide.mutateAsync({ id: approval.id, approve, comment: comment.value.trim() })
    comment.value = ''
  } catch {
    // The toast explains.
  }
}
async function withdraw(approval: Approval) {
  if (
    await confirm({
      title: t('Withdraw this request?'),
      description: t('The approvers no longer need to answer. The request stays in the task history.'),
      confirmLabel: t('Withdraw'),
    })
  )
    actions.cancel.mutate(approval.id)
}

const TONE: Record<ApprovalStatus, { icon: typeof Check; class: string }> = {
  pending: { icon: Clock, class: 'text-warning' },
  approved: { icon: Check, class: 'text-success' },
  rejected: { icon: X, class: 'text-destructive' },
  cancelled: { icon: Undo2, class: 'text-subtle' },
}
const moment = (value: string) => formatDateTime(value, dateStyle.value, timeFormat.value)
</script>

<template>
  <section v-if="!missing && (list.length || (editable && candidates.length))" aria-labelledby="approval-heading">
    <div class="flex items-center gap-2">
      <h3 id="approval-heading" class="mr-auto text-xs font-semibold">{{ t('Approval') }}</h3>
      <UiButton
        v-if="editable && candidates.length && !request && query.data.value && current?.status !== 'pending'"
        variant="ghost"
        size="sm"
        @click="ask"
        ><Stamp />{{ current ? t('Ask again') : t('Request approval') }}</UiButton
      >
    </div>
    <p v-if="query.error.value && !query.data.value" class="text-xs text-destructive" role="alert">
      {{ t('Approvals could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>

    <div v-if="current" class="mt-1 rounded-lg border p-2.5 text-xs">
      <p class="flex flex-wrap items-center gap-1.5 font-medium" :class="TONE[current.status].class">
        <component :is="TONE[current.status].icon" class="size-3.5" aria-hidden="true" />{{
          t(APPROVAL_STATUS[current.status])
        }}
        <span class="font-normal text-subtle"
          >· {{ t('asked by {name}', { name: name(current.requested_by) }) }} · {{ moment(current.created_at) }}</span
        >
      </p>
      <p v-if="current.note" class="mt-1 break-words whitespace-pre-wrap">{{ current.note }}</p>
      <ul class="mt-1.5 flex flex-col gap-1">
        <li v-for="a in current.approvers" :key="a.user_id">
          <span class="flex items-center gap-1.5">
            <component
              :is="TONE[a.decision].icon"
              class="size-3.5 shrink-0"
              :class="TONE[a.decision].class"
              aria-hidden="true"
            />
            <span>{{ name(a.user_id) }}</span>
            <span class="text-subtle">{{
              a.decision === 'pending' ? t('not answered') : t(APPROVAL_STATUS[a.decision])
            }}</span>
          </span>
          <p v-if="a.comment" class="ml-5 break-words whitespace-pre-wrap text-muted">{{ a.comment }}</p>
        </li>
      </ul>
      <div v-if="powers(current).decide" class="mt-2 flex flex-col gap-2 border-t pt-2">
        <UiTextarea
          v-model="comment"
          rows="2"
          maxlength="2000"
          :aria-label="t('Comment on your decision')"
          :placeholder="t('Comment (required to reject)')"
          :aria-invalid="!!decisionError || undefined"
        />
        <p v-if="decisionError" class="text-destructive" role="alert">{{ decisionError }}</p>
        <div class="flex justify-end gap-2">
          <UiButton
            variant="secondary"
            size="sm"
            :disabled="actions.decide.isPending.value"
            @click="decide(current, false)"
            ><X />{{ t('Reject') }}</UiButton
          >
          <UiButton
            variant="primary"
            size="sm"
            :disabled="actions.decide.isPending.value"
            @click="decide(current, true)"
            ><Check />{{ t('Approve') }}</UiButton
          >
        </div>
      </div>
      <div v-if="powers(current).cancel" class="mt-1 flex justify-end">
        <UiButton variant="ghost" size="sm" :disabled="actions.cancel.isPending.value" @click="withdraw(current)">{{
          t('Withdraw request')
        }}</UiButton>
      </div>
    </div>

    <form v-if="request" class="mt-2 flex flex-col gap-2 rounded-lg bg-sunken p-2.5 text-xs" @submit.prevent="send">
      <fieldset class="flex max-h-40 flex-col gap-1.5 overflow-y-auto">
        <legend class="mb-1 font-medium">{{ t('Approvers (all of them must agree)') }}</legend>
        <label v-for="m in candidates" :key="m.user_id" class="flex items-center gap-2">
          <UiCheckbox
            :model-value="request.approvers.includes(m.user_id)"
            :label="m.full_name"
            @update:model-value="toggle(m.user_id, $event === true)"
          />
          {{ m.full_name }}
        </label>
      </fieldset>
      <UiTextarea
        v-model="request.note"
        rows="2"
        maxlength="2000"
        :aria-label="t('What needs approval')"
        :placeholder="t('What needs approval? (optional)')"
      />
      <p v-if="requestError" class="text-destructive" role="alert">{{ requestError }}</p>
      <div class="flex justify-end gap-2">
        <UiButton variant="ghost" size="sm" @click="request = null">{{ t('Cancel') }}</UiButton>
        <UiButton type="submit" variant="primary" size="sm" :loading="actions.request.isPending.value">{{
          t('Send request')
        }}</UiButton>
      </div>
    </form>

    <details v-if="earlier.length" class="mt-2 text-xs text-muted">
      <summary class="cursor-pointer">{{ t('Earlier requests') }} ({{ earlier.length }})</summary>
      <ul class="mt-1 flex flex-col gap-1">
        <li v-for="a in earlier" :key="a.id">
          <span :class="TONE[a.status].class">{{ t(APPROVAL_STATUS[a.status]) }}</span> ·
          {{ moment(a.resolved_at ?? a.created_at) }}
          <p v-for="v in a.approvers.filter((x) => x.comment)" :key="v.user_id" class="ml-3 break-words">
            {{ name(v.user_id) }}: {{ v.comment }}
          </p>
        </li>
      </ul>
    </details>
  </section>
</template>
