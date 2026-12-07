<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { formatDate } from '#shared/utils/dates'
import { useProjectGoals } from '~/features/goals/queries'
import { useProjectContext } from '~/features/projects/context'

const { projectId } = useProjectContext()
const { dateStyle } = usePrefs()
const goals = useProjectGoals(projectId, ref({ status: 'active', limit: 5 }))
</script>

<template>
  <section v-if="!isMissingFeature(goals.error.value)" aria-labelledby="project-goal-summary">
    <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 id="project-goal-summary" class="font-semibold">{{ t('Project goals') }}</h2>
      <UiButton as-child size="sm" variant="ghost"
        ><NuxtLink :to="`/p/${projectId}/goals`">{{ t('View goals') }}</NuxtLink></UiButton
      >
    </div>
    <ErrorState v-if="goals.error.value" :error="goals.error.value" @retry="goals.refetch()" />
    <UiSkeleton v-else-if="goals.isPending.value" class="h-12" />
    <ul v-else-if="goals.data.value?.length" class="divide-y">
      <li v-for="goal in goals.data.value" :key="goal.id" class="py-2">
        <div class="flex flex-wrap items-start justify-between gap-2">
          <span class="min-w-0 break-words font-medium">{{ goal.title }}</span>
          <span v-if="goal.target_date" class="text-xs text-muted">{{ formatDate(goal.target_date, dateStyle) }}</span>
        </div>
        <ProgressBar
          v-if="goal.progress !== null"
          class="mt-1"
          :value="goal.progress"
          :label="t('{name} progress', { name: goal.title })"
        />
        <span v-else class="text-xs text-subtle">{{ t('No linked tasks') }}</span>
      </li>
    </ul>
    <p v-else class="text-xs text-subtle">{{ t('No active goals') }}</p>
  </section>
</template>
