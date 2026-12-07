<script setup lang="ts">
import {
  AlarmClock,
  AtSign,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CircleDot,
  Flag,
  MailPlus,
  MessageSquare,
  MoveRight,
  PencilLine,
  Stamp,
  UserCheck,
  Zap,
} from '@lucide/vue'
import { parseISO } from 'date-fns'
import { toast } from 'vue-sonner'
import { ROLE_LABELS, type NotificationType } from '#shared/constants'
import type { Notification } from '#shared/types/models'
import { formatDate, formatDateTime, toDateKey } from '#shared/utils/dates'
import { t, msg } from '#shared/utils/i18n'
import { describeNotification, notificationPath } from '#shared/utils/notifications'
import { useMarkRead, useNotifications, useUnreadCount, type InboxFilter } from '~/features/notifications/queries'
import { useMyInvitations, useRespondInvitation } from '~/features/workspaces/queries'

useHead({ title: () => t('Inbox') })
const filter = ref<InboxFilter>('all')
const query = useNotifications(filter)
const unread = useUnreadCount()
const mark = useMarkRead()
const invitations = useMyInvitations()
const respond = useRespondInvitation()
const items = computed(() => query.data.value?.pages.flat() ?? [])
const today = useToday()
const { dateStyle, timeFormat } = usePrefs()
const groups = computed(() => {
  const grouped = new Map<string, Notification[]>()
  for (const item of items.value) {
    const key = toDateKey(parseISO(item.created_at))
    const existing = grouped.get(key)
    if (existing) existing.push(item)
    else grouped.set(key, [item])
  }
  return [...grouped]
})
const filters = computed<[InboxFilter, string][]>(() => [
  ['all', t('All')],
  ['unread', t('Unread')],
  ['read', t('Read')],
  ['mentions', t('Mentions')],
  ['assigned', t('Assigned')],
  ['comments', t('Comments')],
  ['deadlines', t('Deadlines and reminders')],
  ['approvals', t('Approvals')],
  ['updates', t('Project updates')],
])
const icons: Record<NotificationType, typeof Bell> = {
  task_assigned: UserCheck,
  task_mentioned: AtSign,
  comment_added: MessageSquare,
  status_changed: MoveRight,
  workspace_invitation: MailPlus,
  deadline_upcoming: CalendarClock,
  task_overdue: CalendarClock,
  sprint_update: Flag,
  task_updated: PencilLine,
  task_reminder: AlarmClock,
  approval_requested: Stamp,
  approval_decided: Stamp,
  automation: Zap,
}

function open(item: Notification) {
  if (!item.read_at) mark.mutate({ id: item.id, read: true })
  void navigateTo(notificationPath(item))
}
async function answer(id: string, accept: boolean, name: string) {
  await respond.mutateAsync({ accept, id })
  toast.success(accept ? t('You joined {name}', { name }) : t('Invitation declined'))
  if (accept) await navigateTo('/')
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col">
    <PageHeader>
      <h1 class="font-semibold">{{ t('Inbox') }}</h1>
      <span v-if="unread.data.value" class="text-xs text-subtle">{{
        t('{count} unread', { count: unread.data.value })
      }}</span>
      <template #actions>
        <UiButton variant="ghost" size="sm" :disabled="!unread.data.value" @click="mark.mutate({ read: true })"
          ><CheckCheck />{{ t('Mark all read') }}</UiButton
        >
        <UiButton as-child variant="ghost" size="sm"
          ><NuxtLink to="/settings/account?tab=notifications">{{ t('Preferences') }}</NuxtLink></UiButton
        >
      </template>
    </PageHeader>
    <div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
      <div class="mx-auto flex max-w-3xl flex-col gap-3">
        <InboxApprovals />
        <InboxReminders />
        <section
          v-if="invitations.data.value?.length"
          :aria-label="t('Pending invitations')"
          class="rounded-xl bg-surface shadow-card"
        >
          <div
            v-for="invite in invitations.data.value"
            :key="invite.id"
            class="flex flex-wrap items-center gap-2 border-b px-3 py-2.5 last:border-b-0"
          >
            <MailPlus class="size-4 text-primary" aria-hidden="true" />
            <p class="min-w-0 flex-1">
              <TransText :source="msg('{who} invited you to {workspace} as {role}')">
                <template #who
                  ><strong>{{ invite.invited_by ?? t('Someone') }}</strong></template
                >
                <template #workspace
                  ><strong>{{ invite.workspace }}</strong></template
                >
                <template #role>{{ t(ROLE_LABELS[invite.role]) }}</template>
              </TransText>
            </p>
            <UiButton
              size="sm"
              variant="primary"
              :disabled="respond.isPending.value"
              @click="answer(invite.id, true, invite.workspace)"
              >{{ t('Accept') }}</UiButton
            >
            <UiButton
              size="sm"
              variant="ghost"
              :disabled="respond.isPending.value"
              @click="answer(invite.id, false, invite.workspace)"
              >{{ t('Decline') }}</UiButton
            >
          </div>
        </section>

        <div
          class="flex w-fit max-w-full overflow-x-auto rounded-lg bg-active p-0.5 whitespace-nowrap"
          role="group"
          :aria-label="t('Filter notifications')"
        >
          <button
            v-for="[value, label] in filters"
            :key="value"
            type="button"
            class="rounded-md px-2.5 py-1 text-xs font-medium text-muted aria-pressed:bg-elevated aria-pressed:text-foreground aria-pressed:shadow-card"
            :aria-pressed="filter === value"
            @click="filter = value"
          >
            {{ label }}
          </button>
        </div>

        <ErrorState v-if="query.error.value && !items.length" :error="query.error.value" @retry="query.refetch()" />
        <div v-else-if="query.isPending.value" class="flex flex-col gap-2" role="status" :aria-label="t('Loading')">
          <UiSkeleton v-for="n in 5" :key="n" class="h-12" />
        </div>
        <div v-else-if="!items.length" class="rounded-xl bg-surface shadow-card">
          <EmptyState
            :icon="Bell"
            :title="filter === 'all' ? t('Your inbox is empty') : t('Nothing matches this filter')"
            :description="t('Assignments, mentions, comments and deadlines arrive here.')"
          />
        </div>
        <div v-else class="space-y-3">
          <section v-for="[day, records] in groups" :key="day" :aria-labelledby="`inbox-${day}`">
            <h2 :id="`inbox-${day}`" class="mb-1 px-1 text-xs font-semibold text-muted">
              {{ day === today ? t('Today') : formatDate(day, dateStyle) }}
            </h2>
            <ul class="overflow-hidden rounded-xl bg-surface shadow-card">
              <li
                v-for="item in records"
                :key="item.id"
                class="flex items-center gap-2 border-b pr-2 last:border-b-0 hover:bg-hover"
              >
                <button
                  type="button"
                  class="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                  @click="open(item)"
                >
                  <component
                    :is="icons[item.type]"
                    class="size-4 shrink-0"
                    :class="item.read_at ? 'text-subtle' : 'text-primary'"
                    aria-hidden="true"
                  />
                  <span class="min-w-0 flex-1">
                    <span class="block truncate" :class="!item.read_at && 'font-semibold'"
                      >{{ describeNotification(item).headline
                      }}<span v-if="!item.read_at" class="sr-only"> {{ t('(unread)') }}</span></span
                    >
                    <span class="block truncate text-xs text-muted">{{ describeNotification(item).detail }}</span>
                  </span>
                  <time class="shrink-0 text-[0.6875rem] text-subtle max-sm:hidden" :datetime="item.created_at">{{
                    formatDateTime(item.created_at, dateStyle, timeFormat)
                  }}</time>
                </button>
                <UiButton
                  variant="ghost"
                  size="icon-sm"
                  :aria-label="item.read_at ? t('Mark as unread') : t('Mark as read')"
                  :title="item.read_at ? t('Mark as unread') : t('Mark as read')"
                  @click="mark.mutate({ id: item.id, read: !item.read_at })"
                  ><component :is="item.read_at ? CircleDot : Check"
                /></UiButton>
              </li>
            </ul>
          </section>
        </div>
        <p v-if="query.isFetchNextPageError.value" class="text-xs text-destructive" role="alert">
          {{ toMessage(query.error.value) }}
        </p>
        <UiButton
          v-if="query.hasNextPage.value"
          variant="ghost"
          class="self-center"
          :loading="query.isFetchingNextPage.value"
          @click="query.fetchNextPage()"
          >{{ t('Load older') }}</UiButton
        >
      </div>
    </div>
  </div>
</template>
