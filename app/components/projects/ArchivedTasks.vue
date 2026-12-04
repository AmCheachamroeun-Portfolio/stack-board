<script setup lang="ts">
import { ArchiveRestore } from '@lucide/vue'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { ARCHIVE_LIMIT, useArchivedTasks } from '~/features/tasks/archive'

const { projectId, board } = useProjectContext()
const { query, restore } = useArchivedTasks(projectId)
const panel = useTaskPanel()
</script>

<template>
  <section>
    <h2 class="font-semibold">{{ t('Archived tasks') }}</h2>
    <p class="mt-0.5 text-xs text-muted">
      {{ t('Archived tasks leave the board but keep their history. Restore one any time.') }}
    </p>
    <UiSkeleton v-if="query.isPending.value" class="mt-2 h-8" />
    <ErrorState v-else-if="query.error.value" :error="query.error.value" @retry="query.refetch()" />
    <p v-else-if="!query.data.value?.length" class="mt-2 text-xs text-subtle">{{ t('Nothing is archived.') }}</p>
    <template v-else>
      <ul class="mt-2">
        <li v-for="task in query.data.value" :key="task.id" class="flex items-center gap-2 border-t py-1.5">
          <button type="button" class="min-w-0 flex-1 truncate text-left hover:underline" @click="panel.open(task.id)">
            <span class="text-xs text-subtle tabular-nums">{{ taskKey(board.project.key, task.number) }}</span>
            {{ task.title }}
          </button>
          <UiButton
            v-if="board.can_edit"
            variant="ghost"
            size="sm"
            :disabled="restore.isPending.value"
            :aria-label="t('Restore {name}', { name: task.title })"
            @click="restore.mutate(task.id)"
            ><ArchiveRestore />{{ t('Restore') }}</UiButton
          >
        </li>
      </ul>
      <p v-if="query.data.value.length === ARCHIVE_LIMIT" class="mt-1 text-xs text-subtle">
        {{ t('Showing the {count} most recently archived.', { count: ARCHIVE_LIMIT }) }}
      </p>
    </template>
  </section>
</template>
