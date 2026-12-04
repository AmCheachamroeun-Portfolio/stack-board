<script setup lang="ts">
import { t } from '#shared/utils/i18n'
import { Github } from '~/utils/brandIcons'
import { LINK_KINDS, linkReference, parseGitHubUrl, type LinkKind } from '#shared/utils/github'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { useRecentLinks } from '~/features/projects/overview'

const { projectId, board } = useProjectContext()
const route = useRoute()
// Repositories arrived in the same database update as task links.
const available = computed(() => board.value.repositories !== undefined)
const query = useRecentLinks(projectId, available)
const rows = computed(() =>
  (query.data.value ?? []).map((link) => {
    const task = board.value.tasks.find((t) => t.id === link.task_id)
    return {
      link,
      kind: t(LINK_KINDS[link.kind as LinkKind]),
      // Only an address that still reads as GitHub is ever made clickable.
      href: parseGitHubUrl(link.url)?.url,
      name: link.title || linkReference(link),
      task: task ? taskKey(board.value.project.key, task.number) : null,
    }
  }),
)
</script>

<template>
  <section
    v-if="available && rows.length"
    class="rounded-xl bg-surface p-3 shadow-card sm:p-4"
    aria-labelledby="overview-links-heading"
  >
    <h2 id="overview-links-heading" class="font-semibold">{{ t('Recent GitHub links') }}</h2>
    <ul class="mt-2 flex flex-col gap-2">
      <li v-for="row in rows" :key="row.link.id" class="flex items-start gap-1.5 text-xs">
        <Github class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span class="min-w-0 flex-1">
          <a
            v-if="row.href"
            :href="row.href"
            target="_blank"
            rel="noopener noreferrer"
            class="block truncate hover:underline"
            >{{ row.name }}</a
          >
          <span v-else class="block truncate">{{ row.name }}</span>
          <span class="text-[0.6875rem] text-subtle"
            >{{ row.kind
            }}<template v-if="row.task">
              {{ t('on') }}
              <NuxtLink :to="{ query: { ...route.query, task: row.link.task_id } }" class="hover:underline">{{
                row.task
              }}</NuxtLink></template
            ></span
          >
        </span>
      </li>
    </ul>
  </section>
</template>
