<script setup lang="ts">
import type { TaskSummary } from '#shared/types/models'
import { taskKey } from '#shared/utils/tasks'

defineProps<{ task: TaskSummary }>()
</script>

<template>
  <li class="flex items-center border-b last:border-b-0">
    <NuxtLink
      :to="{ path: `/p/${task.project_id}/board`, query: { task: task.id } }"
      class="flex min-h-(--row-height) min-w-0 flex-1 items-center gap-2 px-3 py-1 hover:bg-hover"
    >
      <TypeIcon :type="task.type" />
      <span class="w-18 shrink-0 text-xs text-subtle tabular-nums max-sm:hidden">{{
        taskKey(task.project_key, task.number)
      }}</span>
      <span class="min-w-0 flex-1 truncate font-medium" :class="task.completed_at && 'text-muted line-through'">{{
        task.title
      }}</span>
      <span class="flex max-w-40 items-center gap-1.5 truncate text-xs text-muted max-md:hidden"
        ><span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(task.project_color) }" />{{
          task.project_name
        }}</span
      >
      <span class="w-24 truncate text-xs text-subtle max-lg:hidden">{{ task.column_name }}</span>
      <PriorityIcon :priority="task.priority" />
      <span class="w-20 shrink-0 text-right text-xs"
        ><DueChip v-if="task.due_date" :due="task.due_date" :completed-at="task.completed_at"
      /></span>
    </NuxtLink>
    <slot />
  </li>
</template>
