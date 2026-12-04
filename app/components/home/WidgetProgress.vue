<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { doneShare } from '#shared/utils/tasks'
import { useProjects } from '~/features/projects/queries'

const SHOWN = 8
const query = useProjects()
// Favourites first, then the projects with the most left to do.
const list = computed(() =>
  (query.data.value ?? [])
    .filter((p) => !p.archived_at && p.task_count)
    .sort(
      (a, b) =>
        Number(b.is_favorite) - Number(a.is_favorite) ||
        b.task_count - b.completed_count - (a.task_count - a.completed_count),
    )
    .slice(0, SHOWN),
)
</script>

<template>
  <WidgetCard :title="t('Project progress')">
    <div v-if="!query.data.value" class="p-3"><UiSkeleton class="h-16" /></div>
    <p v-else-if="!list.length" class="px-3 py-4 text-xs text-subtle">{{ t('No project has tasks yet.') }}</p>
    <ul v-else>
      <li v-for="p in list" :key="p.id" class="border-b last:border-b-0">
        <NuxtLink :to="`/p/${p.id}/overview`" class="block px-3 py-2 text-xs hover:bg-hover">
          <span class="flex items-center gap-1.5">
            <span class="size-2 shrink-0 rounded-full" :style="{ background: colorVar(p.color) }" />
            <span class="min-w-0 flex-1 truncate font-medium">{{ p.name }}</span>
            <HealthBadge :health="p.health" />
            <span class="text-muted tabular-nums">{{ p.completed_count }}/{{ p.task_count }}</span>
          </span>
          <ProgressBar
            class="mt-1.5"
            :value="doneShare(p.completed_count, p.task_count) ?? 0"
            :label="t('Progress of {name}', { name: p.name })"
          />
        </NuxtLink>
      </li>
    </ul>
  </WidgetCard>
</template>
