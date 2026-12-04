<script setup lang="ts">
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import type { HomeData } from '#shared/types/models'
import { t } from '#shared/utils/i18n'

defineProps<{ activity: HomeData['activity'] }>()
const ago = (value: string) => formatDistanceToNowStrict(parseISO(value), { addSuffix: true })
</script>

<template>
  <section aria-labelledby="activity-heading" class="min-w-0">
    <h2 id="activity-heading" class="mb-1.5 px-1 font-semibold">{{ t('Recent activity') }}</h2>
    <p v-if="!activity.length" class="px-1 text-xs text-subtle">
      {{ t('Changes in your projects will be listed here.') }}
    </p>
    <ol class="flex flex-col">
      <li v-for="entry in activity.slice(0, 10)" :key="entry.id" class="flex gap-2 px-1 py-1.5">
        <UserAvatar :name="entry.actor_name ?? t('System')" :path="entry.avatar_path" :size="20" />
        <p class="min-w-0 text-xs break-words text-muted">
          <strong class="text-foreground">{{ entry.actor_name ?? t('Someone') }}</strong
          >{{ ' ' }}
          <NuxtLink
            v-if="entry.task_id && entry.project_id"
            :to="{ path: `/p/${entry.project_id}/board`, query: { task: entry.task_id } }"
            class="hover:text-foreground hover:underline"
            >{{ activityText(entry.action, entry.meta) }}</NuxtLink
          >
          <template v-else>{{ activityText(entry.action, entry.meta) }}</template>
          <span class="block text-[0.6875rem] text-subtle">{{ ago(entry.created_at) }}</span>
        </p>
      </li>
    </ol>
  </section>
</template>
