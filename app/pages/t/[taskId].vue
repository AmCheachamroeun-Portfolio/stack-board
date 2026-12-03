<script setup lang="ts">
import { useTaskDetail } from '~/features/tasks/board'

const route = useRoute()
const { data, error, refetch } = useTaskDetail(computed(() => String(route.params.taskId)))
watch(
  data,
  (task) => {
    if (task) void navigateTo(`/p/${task.project_id}/board?task=${task.id}`, { replace: true })
  },
  { immediate: true },
)
</script>

<template>
  <ErrorState v-if="error" :error="error" @retry="refetch()" />
  <div v-else class="p-6" role="status" aria-label="Opening task"><UiSkeleton class="h-8 max-w-md" /></div>
</template>
