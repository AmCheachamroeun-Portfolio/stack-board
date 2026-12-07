<script setup lang="ts">
import { formatDateTime } from '#shared/utils/dates'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useMyReminders } from '~/features/reminders/queries'
import { useWorkspace } from '~/features/workspaces/queries'

const { id } = useWorkspace()
const query = useMyReminders(id)
const list = computed(() => query.data.value ?? [])
const { dateStyle, timeFormat } = usePrefs()
</script>

<template>
  <details v-if="list.length" class="rounded-xl bg-surface text-xs shadow-card">
    <summary class="cursor-pointer px-3 py-2 font-medium">{{ t('Upcoming reminders') }} ({{ list.length }})</summary>
    <ul class="divide-y border-t">
      <li v-for="r in list" :key="r.id">
        <NuxtLink
          :to="`/p/${r.project_id}/board?task=${r.task_id}`"
          class="flex flex-wrap gap-x-2 px-3 py-2 hover:bg-hover"
        >
          <span class="text-subtle tabular-nums">{{ taskKey(r.project_key, r.number) }}</span>
          <span class="min-w-0 flex-1 basis-40 truncate">{{ r.title }}</span>
          <span class="text-muted">{{
            r.remind_at ? formatDateTime(r.remind_at, dateStyle, timeFormat) : t('waiting for a due date')
          }}</span>
        </NuxtLink>
      </li>
    </ul>
  </details>
</template>
