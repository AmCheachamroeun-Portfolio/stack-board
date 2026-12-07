<script setup lang="ts">
import { useMutation } from '@tanstack/vue-query'
import { X } from '@lucide/vue'
import { linkReference, parseRepository } from '#shared/utils/github'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { useBoardCache } from '~/features/tasks/board'
import { Github } from '~/utils/brandIcons'

const { projectId, board } = useProjectContext()
const db = useDb()
const { invalidate } = useBoardCache()
const { announce } = useProjectChannel()
const repositories = computed(() => board.value.repositories)

const draft = ref('')
const error = ref('')
watch(draft, () => (error.value = ''))
const change = useMutation({
  mutationFn: async (v: { add?: string; remove?: string }) => {
    if (v.add) await check(db.from('project_repositories').insert({ project_id: projectId.value, url: v.add }))
    else await affected(db.from('project_repositories').delete().eq('id', v.remove!).select('id'))
  },
  onSuccess: () => announce(projectId.value),
  onSettled: () => invalidate(projectId.value),
})
async function add() {
  const parsed = parseRepository(draft.value)
  if (!parsed) return void (error.value = t('Enter a GitHub repository as owner/name or its github.com address.'))
  if (repositories.value?.some((r) => r.url.toLowerCase() === parsed.url.toLowerCase()))
    return void (error.value = t('That repository is already listed.'))
  try {
    await change.mutateAsync({ add: parsed.url })
    draft.value = ''
  } catch {
    // The toast explains.
  }
}
</script>

<template>
  <section v-if="repositories" aria-labelledby="repositories-heading">
    <h2 id="repositories-heading" class="font-semibold">{{ t('GitHub repositories') }}</h2>
    <p class="mt-0.5 text-xs text-muted">
      {{
        t(
          'Listed in the project header for quick access. StackBoard only stores the address and never signs in to GitHub on your behalf.',
        )
      }}
    </p>
    <ul class="mt-2">
      <li v-for="repo in repositories" :key="repo.id" class="flex items-center gap-2 border-t py-1.5">
        <Github class="size-3.5 shrink-0 text-subtle" />
        <a
          :href="repo.url"
          target="_blank"
          rel="noopener noreferrer"
          class="min-w-0 flex-1 truncate hover:text-primary hover:underline"
          >{{ linkReference({ ...repo, kind: 'repository', reference: null }) }}</a
        >
        <UiButton
          v-if="board.can_manage"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('Remove repository {name}', { name: `${repo.repo_owner}/${repo.repo_name}` })"
          @click="change.mutate({ remove: repo.id })"
          ><X
        /></UiButton>
      </li>
    </ul>
    <p v-if="!repositories.length && !board.can_manage" class="text-xs text-subtle">
      {{ t('No repositories listed.') }}
    </p>
    <form v-if="board.can_manage" class="mt-2 flex items-start gap-2" @submit.prevent="add">
      <div class="min-w-0 flex-1">
        <UiInput
          v-model="draft"
          maxlength="500"
          :placeholder="t('owner/name')"
          :aria-label="t('Repository to add')"
          :aria-invalid="!!error || undefined"
        />
        <p v-if="error" class="mt-1 text-xs text-destructive" role="alert">{{ error }}</p>
      </div>
      <UiButton type="submit" :loading="change.isPending.value" :disabled="!draft.trim()">{{ t('Add') }}</UiButton>
    </form>
  </section>
</template>
