<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import type { SummaryTask } from '#shared/types/summary'

/** One titled list on the weekly summary. The database sends the first twenty, and the true count. */
const props = defineProps<{ title: string; count: number; tasks: SummaryTask[]; empty: string }>()
const hidden = computed(() => Math.max(0, props.count - props.tasks.length))
</script>

<template>
  <WidgetCard :title="title">
    <template #header
      ><span class="text-xs text-muted tabular-nums">{{ count }}</span></template
    >
    <p v-if="!tasks.length" class="px-3 py-4 text-xs text-subtle">{{ empty }}</p>
    <ul v-else>
      <li v-for="task in tasks" :key="task.id" class="border-b last:border-b-0">
        <NuxtLink
          :to="{ path: `/p/${task.project_id}/board`, query: { task: task.id } }"
          class="flex min-h-(--row-height) items-center gap-2 px-3 py-1 hover:bg-hover"
        >
          <span
            class="size-2 shrink-0 rounded-full"
            :style="{ background: colorVar(task.project_color) }"
            :title="task.project_name"
          />
          <span class="shrink-0 text-xs text-subtle tabular-nums max-sm:hidden">{{
            taskKey(task.project_key, task.number)
          }}</span>
          <span class="min-w-0 flex-1 truncate" :class="task.completed_at && 'text-muted line-through'">{{
            task.title
          }}</span>
          <PriorityIcon :priority="task.priority" />
          <span class="w-20 shrink-0 text-right text-xs"
            ><DueChip v-if="task.due_date" :due="task.due_date" :completed-at="task.completed_at"
          /></span>
        </NuxtLink>
      </li>
    </ul>
    <p v-if="hidden" class="border-t px-3 py-2 text-xs text-subtle">
      {{ t('Showing the first {shown}. {hidden} more are not listed.', { shown: tasks.length, hidden }) }}
    </p>
  </WidgetCard>
</template>
