<script setup lang="ts">
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import { RUN_STATUS } from '#shared/utils/automation'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useAutomationRuns } from '~/features/automation/queries'
import { useProjectContext } from '~/features/projects/context'

const props = defineProps<{ ruleId: string }>()
const { projectId, board } = useProjectContext()
const query = useAutomationRuns(computed(() => props.ruleId))
const tasks = computed(() => new Map(board.value.tasks.map((task) => [task.id, task])))
const name = (id: string) => {
  const task = tasks.value.get(id)
  return task ? `${taskKey(board.value.project.key, task.number)} ${task.title}` : t('Open task')
}
const ago = (value: string) => formatDistanceToNowStrict(parseISO(value), { addSuffix: true })
</script>

<template>
  <div class="rounded-lg bg-sunken px-3 py-2 text-xs">
    <p v-if="query.error.value && !query.data.value" class="text-destructive" role="alert">
      {{ t('The history could not be loaded.') }}
      <button type="button" class="underline" @click="query.refetch()">{{ t('Retry') }}</button>
    </p>
    <UiSkeleton v-else-if="!query.data.value" class="h-6" />
    <p v-else-if="!query.data.value.length" class="text-subtle">{{ t('This rule has not run yet.') }}</p>
    <ol v-else class="max-h-56 divide-y overflow-y-auto">
      <li v-for="run in query.data.value" :key="run.id" class="flex flex-wrap items-baseline gap-x-2 py-1">
        <span class="font-semibold" :class="run.status === 'failed' && 'text-destructive'">{{
          t(RUN_STATUS[run.status])
        }}</span>
        <NuxtLink
          v-if="run.task_id"
          :to="{ path: `/p/${projectId}/board`, query: { task: run.task_id } }"
          class="max-w-64 truncate hover:underline"
          >{{ name(run.task_id) }}</NuxtLink
        >
        <span v-else class="text-subtle">{{ t('A deleted task') }}</span>
        <span class="ml-auto text-subtle">{{ ago(run.created_at) }}</span>
        <span v-if="run.detail" class="basis-full text-muted">{{ t(run.detail) }}</span>
      </li>
    </ol>
    <p class="mt-1 text-subtle">{{ t('The last 30 runs are shown.') }}</p>
  </div>
</template>
