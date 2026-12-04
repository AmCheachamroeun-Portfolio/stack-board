<script setup lang="ts">
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useRecentTasks } from '~/features/summary/queries'
import { useWorkspace } from '~/features/workspaces/queries'

const { id } = useWorkspace()
const query = useRecentTasks(id)
const list = computed(() => query.data.value ?? [])
const ago = (value: string) => formatDistanceToNowStrict(parseISO(value), { addSuffix: true })
</script>

<template>
  <WidgetCard v-if="!isMissingFeature(query.error.value)" :title="t('Recently viewed tasks')">
    <ErrorState v-if="query.error.value && !query.data.value" :error="query.error.value" @retry="query.refetch()" />
    <div v-else-if="!query.data.value" class="p-3"><UiSkeleton class="h-16" /></div>
    <p v-else-if="!list.length" class="px-3 py-4 text-xs text-subtle">{{ t('Tasks you open are listed here.') }}</p>
    <ul v-else>
      <li v-for="task in list" :key="task.id" class="border-b last:border-b-0">
        <NuxtLink
          :to="{ path: `/p/${task.project_id}/board`, query: { task: task.id } }"
          class="flex min-h-(--row-height) items-center gap-2 px-3 py-1 hover:bg-hover"
        >
          <span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(task.project_color) }" />
          <span class="shrink-0 text-xs text-subtle tabular-nums max-sm:hidden">{{
            taskKey(task.project_key, task.number)
          }}</span>
          <span class="min-w-0 flex-1 truncate" :class="task.completed_at && 'text-muted line-through'">{{
            task.title
          }}</span>
          <span class="shrink-0 text-[0.6875rem] text-subtle">{{ ago(task.viewed_at) }}</span>
        </NuxtLink>
      </li>
    </ul>
  </WidgetCard>
</template>
