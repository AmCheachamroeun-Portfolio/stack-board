<script setup lang="ts">
import { FolderPlus } from '@lucide/vue'
import { formatDistanceToNowStrict, parseISO } from 'date-fns'
import type { HomeData } from '#shared/types/models'
import { t } from '#shared/utils/i18n'
import { canCreateProjects } from '#shared/utils/permissions'
import { useProjects } from '~/features/projects/queries'
import { useWorkspace } from '~/features/workspaces/queries'

defineProps<{ projects: HomeData['recent_projects'] }>()
const ui = useUiStore()
const { role, workspace } = useWorkspace()
// The sidebar already reads the project list; statuses come from it rather than a second read.
const list = useProjects()
const health = (id: string) => list.data.value?.find((p) => p.id === id)?.health
const ago = (value: string) => formatDistanceToNowStrict(parseISO(value), { addSuffix: true })
</script>

<template>
  <section aria-labelledby="recent-heading" class="min-w-0">
    <h2 id="recent-heading" class="mb-1.5 px-1 font-semibold">{{ t('Recent projects') }}</h2>
    <ul v-if="projects.length" class="grid grid-cols-[repeat(auto-fill,minmax(13rem,1fr))] gap-2">
      <li v-for="project in projects" :key="project.id">
        <NuxtLink
          :to="`/p/${project.id}`"
          class="flex items-center gap-2.5 rounded-lg bg-surface px-3 py-2.5 shadow-card transition-shadow hover:shadow-raised"
        >
          <EntityIcon :icon="project.icon" :color="project.color" :size="28" />
          <span class="min-w-0"
            ><span class="flex items-center gap-1.5"
              ><span class="truncate font-medium">{{ project.name }}</span
              ><HealthBadge :health="health(project.id)" /></span
            ><span class="block text-[0.6875rem] text-subtle">{{
              t('Opened {when}', { when: ago(project.visited_at) })
            }}</span></span
          >
        </NuxtLink>
      </li>
    </ul>
    <div v-else class="rounded-xl bg-surface shadow-card">
      <EmptyState
        :icon="FolderPlus"
        :title="t('No recent projects')"
        :description="t('Open or create a project in {workspace}.', { workspace: workspace?.name ?? '' })"
      >
        <UiButton v-if="canCreateProjects(role)" variant="primary" @click="ui.newProject = true">{{
          t('New project')
        }}</UiButton>
        <UiButton as-child
          ><NuxtLink to="/projects">{{ t('Browse projects') }}</NuxtLink></UiButton
        >
      </EmptyState>
    </div>
  </section>
</template>
