<script setup lang="ts">
import { useInfiniteQuery } from '@tanstack/vue-query'
import { addDays, parseISO } from 'date-fns'
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { queryKeys } from '~/features/queryKeys'
import { useMembers } from '~/features/workspaces/queries'

const props = defineProps<{ workspaceId: string }>()
const db = useDb()
const { dateStyle, timeFormat } = usePrefs()
const members = useMembers(computed(() => props.workspaceId))
const event = ref('')
const actor = ref('')
const from = ref('')
const through = ref('')
const actorId = computed(() => actor.value.trim())
const badActor = computed(() => !!actorId.value && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(actorId.value))
const badRange = computed(() => !!from.value && !!through.value && from.value > through.value)
const eventLabels: Record<string, string> = {
  'workspace.updated': 'Workspace settings changed',
  'member.added': 'Workspace member added',
  'member.removed': 'Workspace member removed',
  'member.role_changed': 'Workspace role changed',
  'invitation.created': 'Invitation created',
  'invitation.updated': 'Invitation updated',
  'invitation.accepted': 'Invitation accepted',
  'invitation.declined': 'Invitation declined',
  'invitation.revoked': 'Invitation revoked',
  'invitation.removed': 'Invitation removed',
  'project.created': 'Project created',
  'project.updated': 'Project settings changed',
  'project.archived': 'Project archived',
  'project.restored': 'Project restored',
  'project.deleted': 'Project deleted',
  'project.visibility_changed': 'Project visibility changed',
  'project.access_added': 'Project access granted',
  'project.access_removed': 'Project access removed',
  'task.archived': 'Task archived',
  'task.restored': 'Task restored',
  'task.deleted': 'Task deleted',
  'note.archived': 'Note archived',
  'note.restored': 'Note restored',
  'custom_field.created': 'Custom field created',
  'custom_field.updated': 'Custom field changed',
  'custom_field.deleted': 'Custom field deleted',
  'automation_rule.created': 'Automation rule created',
  'automation_rule.updated': 'Automation rule changed',
  'automation_rule.deleted': 'Automation rule deleted',
  'task_template.created': 'Task template created',
  'task_template.updated': 'Task template changed',
  'task_template.deleted': 'Task template deleted',
  'project_template.created': 'Project template created',
  'project_template.updated': 'Project template changed',
  'project_template.deleted': 'Project template deleted',
  'checklist_template.created': 'Checklist template created',
  'checklist_template.updated': 'Checklist template changed',
  'checklist_template.deleted': 'Checklist template deleted',
}
const size = 25
const query = useInfiniteQuery({
  queryKey: computed(() =>
    queryKeys.workspaceAudit.of(props.workspaceId, event.value, actorId.value, from.value, through.value),
  ),
  enabled: computed(() => !badActor.value && !badRange.value),
  initialPageParam: null as number | null,
  queryFn: ({ pageParam, signal, queryKey: [, workspace, eventName, person, first, last] }) => {
    let request = db
      .from('workspace_audit_events')
      .select('id, entity_id, project_id, actor_id, event, created_at, actor:profiles(full_name)')
      .eq('workspace_id', workspace)
      .order('id', { ascending: false })
      .limit(size)
      .abortSignal(signal)
    if (pageParam !== null) request = request.lt('id', pageParam)
    if (eventName) request = request.eq('event', eventName)
    if (person) request = request.eq('actor_id', person)
    if (first) request = request.gte('created_at', parseISO(first).toISOString())
    if (last) request = request.lt('created_at', addDays(parseISO(last), 1).toISOString())
    return unwrap(request)
  },
  getNextPageParam: (page) => (page.length === size ? page.at(-1)?.id : undefined),
})
const items = computed(() => query.data.value?.pages.flat() ?? [])
</script>

<template>
  <section class="space-y-3">
    <h2 class="font-semibold">{{ t('Audit log') }}</h2>
    <form class="grid gap-2 sm:grid-cols-2" @submit.prevent>
      <UiField v-slot="{ id }" :label="t('Event type')">
        <UiSelect :id="id" v-model="event" class="w-full">
          <option value="">{{ t('All events') }}</option>
          <option v-for="(label, key) in eventLabels" :key="key" :value="key">{{ t(label) }}</option>
        </UiSelect>
      </UiField>
      <UiField
        v-slot="{ id, invalid }"
        :label="t('Actor ID')"
        :error="badActor ? t('Enter a valid account ID.') : undefined"
      >
        <UiInput :id="id" v-model="actor" list="audit-actors" maxlength="36" :aria-invalid="invalid" />
        <datalist id="audit-actors">
          <option v-for="member in members.data.value ?? []" :key="member.user_id" :value="member.user_id">
            {{ member.full_name }}
          </option>
        </datalist>
      </UiField>
      <UiField v-slot="{ id }" :label="t('Start date')">
        <UiInput :id="id" v-model="from" type="date" />
      </UiField>
      <UiField
        v-slot="{ id, invalid }"
        :label="t('End date')"
        :error="badRange ? t('The end date must be on or after the start date.') : undefined"
      >
        <UiInput :id="id" v-model="through" type="date" :aria-invalid="invalid" />
      </UiField>
    </form>
    <template v-if="!badActor && !badRange">
      <ErrorState v-if="query.error.value && !items.length" :error="query.error.value" @retry="query.refetch()" />
      <UiSkeleton v-else-if="query.isPending.value" class="h-24" />
      <p v-else-if="!items.length" class="text-sm text-subtle">{{ t('No matching audit events') }}</p>
      <ul v-else class="divide-y rounded-xl bg-surface shadow-card">
        <li v-for="item in items" :key="item.id" class="space-y-1 px-3 py-2">
          <div class="flex flex-wrap justify-between gap-x-2">
            <span class="font-medium">{{ t(eventLabels[item.event] ?? 'Workspace activity') }}</span>
            <time class="text-xs text-subtle" :datetime="item.created_at">{{
              formatDateTime(item.created_at, dateStyle, timeFormat)
            }}</time>
          </div>
          <p class="break-all text-xs text-muted">
            {{ item.actor?.full_name || item.actor_id || t('Actor unavailable') }}
          </p>
          <p class="break-all text-xs text-subtle">
            {{ t('Entity ID') }} · {{ item.entity_id }}
            <NuxtLink
              v-if="item.project_id && item.event !== 'project.deleted'"
              class="ml-2 text-primary hover:underline"
              :to="`/p/${item.project_id}/overview`"
              >{{ t('Open project') }}</NuxtLink
            >
          </p>
        </li>
      </ul>
      <p v-if="query.isFetchNextPageError.value" class="text-xs text-destructive" role="alert">
        {{ toMessage(query.error.value) }}
      </p>
      <UiButton
        v-if="query.hasNextPage.value"
        size="sm"
        :loading="query.isFetchingNextPage.value"
        @click="query.fetchNextPage()"
      >
        {{ t('Load older') }}
      </UiButton>
    </template>
  </section>
</template>
