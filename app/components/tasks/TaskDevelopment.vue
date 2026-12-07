<script setup lang="ts">
import {
  BookMarked,
  CircleDot,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Pencil,
  Plus,
  Tag,
  X,
} from '@lucide/vue'
import type { DevelopmentLink, TaskDetail } from '#shared/types/models'
import { formatDate, toDateKey } from '#shared/utils/dates'
import { LINK_KINDS, linkReference, parseGitHubUrl, type LinkKind } from '#shared/utils/github'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { useDevelopmentLinks } from '~/features/tasks/development'

const props = defineProps<{ task: TaskDetail }>()
const { projectId, board } = useProjectContext()
const links = useDevelopmentLinks(
  projectId,
  computed(() => props.task.id),
)
const { dateStyle } = usePrefs()
const { confirm } = useConfirm()

// Bound rather than written in the template: the type checker mistakes a static "//" for a comment.
const EXAMPLE = 'https://github.com/owner/repo/pull/12'

const icons = {
  repository: BookMarked,
  issue: CircleDot,
  pull_request: GitPullRequest,
  commit: GitCommitHorizontal,
  branch: GitBranch,
  release: Tag,
}
const rows = computed(() =>
  (props.task.development_links ?? []).map((link) => ({
    link,
    kind: link.kind as LinkKind,
    // Only an address that still reads as GitHub is ever made clickable.
    href: parseGitHubUrl(link.url)?.url,
    reference: linkReference(link),
    author: board.value.members.find((m) => m.user_id === link.created_by)?.full_name,
  })),
)

/** The form is open for a new link ('') or for the link with this id. */
const editing = ref<string | null>(null)
const form = reactive({ url: '', title: '' })
const error = ref('')
const parsed = computed(() => parseGitHubUrl(form.url))
const preview = computed(() => parsed.value && `${t(LINK_KINDS[parsed.value.kind])} · ${linkReference(parsed.value)}`)
const busy = computed(() => links.add.isPending.value || links.update.isPending.value)

function edit(link?: DevelopmentLink) {
  editing.value = link?.id ?? ''
  form.url = link?.url ?? ''
  form.title = link?.title ?? ''
  error.value = ''
}
async function save() {
  const value = parsed.value
  if (!value)
    return void (error.value = t(
      'Paste a github.com link to a repository, issue, pull request, commit, branch or release.',
    ))
  const duplicate = rows.value.some(
    (row) => row.link.id !== editing.value && row.href?.toLowerCase() === value.url.toLowerCase(),
  )
  if (duplicate) return void (error.value = t('That link is already on this task.'))
  const input = { url: value.url, title: form.title.trim() || null }
  try {
    if (editing.value) await links.update.mutateAsync({ id: editing.value, ...input })
    else await links.add.mutateAsync(input)
    editing.value = null
  } catch {
    // The toast explains; what was typed stays in the form.
  }
}
watch(
  () => form.url,
  () => (error.value = ''),
)
async function remove(link: DevelopmentLink) {
  if (
    await confirm({
      title: t('Remove link?'),
      description: t('{link} is unlinked from this task. Nothing changes on GitHub.', { link: linkReference(link) }),
      confirmLabel: t('Remove'),
      destructive: true,
    })
  )
    links.remove.mutate(link.id)
}
</script>

<template>
  <section v-if="task.development_links && (board.can_edit || rows.length)" aria-labelledby="development-heading">
    <div class="flex items-center gap-2">
      <h3 id="development-heading" class="text-xs font-semibold">{{ t('Development') }}</h3>
      <span v-if="rows.length" class="text-xs text-subtle tabular-nums">{{ rows.length }}</span>
      <UiButton v-if="board.can_edit && editing === null" variant="ghost" size="sm" class="ml-auto" @click="edit()"
        ><Plus />{{ t('Link GitHub') }}</UiButton
      >
    </div>
    <ul v-if="rows.length" class="mt-1">
      <li v-for="row in rows" :key="row.link.id" class="flex items-start gap-2 py-1">
        <component :is="icons[row.kind]" class="mt-0.5 size-4 shrink-0 text-subtle" aria-hidden="true" />
        <div class="min-w-0 flex-1">
          <a
            v-if="row.href"
            :href="row.href"
            target="_blank"
            rel="noopener noreferrer"
            class="block truncate font-medium hover:text-primary hover:underline"
            >{{ row.link.title ?? row.reference
            }}<span class="sr-only"> {{ t('(opens GitHub in a new tab)') }}</span></a
          >
          <span v-else class="block truncate">{{ row.link.title ?? row.link.url }}</span>
          <p class="truncate text-[0.6875rem] text-subtle">
            {{ t(LINK_KINDS[row.kind]) }}<template v-if="row.link.title"> · {{ row.reference }}</template> ·
            {{
              row.author
                ? t('added by {name} {date}', {
                    name: row.author,
                    date: formatDate(toDateKey(new Date(row.link.created_at)), dateStyle),
                  })
                : t('added {date}', { date: formatDate(toDateKey(new Date(row.link.created_at)), dateStyle) })
            }}
          </p>
        </div>
        <template v-if="board.can_edit">
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Edit link {name}', { name: row.reference })"
            @click="edit(row.link)"
            ><Pencil
          /></UiButton>
          <UiButton
            variant="ghost"
            size="icon-sm"
            :aria-label="t('Remove link {name}', { name: row.reference })"
            @click="remove(row.link)"
            ><X
          /></UiButton>
        </template>
      </li>
    </ul>
    <p v-else-if="editing === null" class="mt-1 text-xs text-subtle">
      {{ t('Link the pull requests, issues, commits or branches for this task.') }}
    </p>
    <form
      v-if="editing !== null"
      class="mt-1.5 flex flex-col gap-2 rounded-lg border bg-sunken p-2.5"
      :aria-label="editing ? t('Edit link') : t('New link')"
      @submit.prevent="save"
      @keydown.esc.stop.prevent="editing = null"
    >
      <UiField :label="t('GitHub URL')" :error="error" :hint="preview ?? undefined">
        <template #default="{ id, invalid, described }">
          <UiInput
            :id="id"
            v-model="form.url"
            type="url"
            maxlength="500"
            autofocus
            autocomplete="off"
            :placeholder="EXAMPLE"
            :aria-invalid="invalid"
            :aria-describedby="described"
          />
        </template>
      </UiField>
      <UiField v-slot="{ id }" :label="t('Title (optional)')"
        ><UiInput :id="id" v-model="form.title" maxlength="200" autocomplete="off"
      /></UiField>
      <div class="flex justify-end gap-1.5">
        <UiButton size="sm" variant="ghost" @click="editing = null">{{ t('Cancel') }}</UiButton>
        <UiButton type="submit" size="sm" variant="primary" :loading="busy">{{
          editing ? t('Save link') : t('Add link')
        }}</UiButton>
      </div>
    </form>
  </section>
</template>
