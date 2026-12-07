<script setup lang="ts">
import { Download, Eye, FolderOpen } from '@lucide/vue'
import { useMutation, useQuery } from '@tanstack/vue-query'
import { refDebounced } from '@vueuse/core'
import { ATTACHMENT_TYPES } from '#shared/constants'
import type { Database } from '#shared/types/database.types'
import { formatDate } from '#shared/utils/dates'
import { PREVIEW_TYPES, formatBytes } from '#shared/utils/files'
import { t } from '#shared/utils/i18n'
import { taskKey } from '#shared/utils/tasks'
import { useProjectContext } from '~/features/projects/context'
import { queryKeys } from '~/features/queryKeys'
import { useAttachmentLink } from '~/features/tasks/attachments'

type ProjectFile = Database['public']['Functions']['get_project_files']['Returns'][number]

const { projectId, board } = useProjectContext()
const { dateStyle } = usePrefs()
const db = useDb()
const signedUrl = useAttachmentLink()
const search = ref('')
const term = refDebounced(
  computed(() => search.value.trim()),
  250,
)
const type = ref('')
const sort = ref('newest')
const page = ref(0)
const pageSize = 50
const preview = ref<{ name: string; url: string } | null>(null)
const kinds = Object.keys(ATTACHMENT_TYPES).map((mime) => ({
  mime,
  label: mime === 'application/pdf' ? 'PDF' : (mime.split('/').at(-1)?.toUpperCase() ?? mime),
}))
watch(
  [projectId, term, type, sort],
  () => {
    page.value = 0
    preview.value = null
  },
  { flush: 'sync' },
)
const read = useQuery({
  queryKey: computed(
    () => [...queryKeys.projectFiles.of(projectId.value), term.value, type.value, sort.value, page.value] as const,
  ),
  queryFn: ({ signal, queryKey: [, project, query, mime, order, index] }) =>
    unwrap(
      db
        .rpc('get_project_files', {
          p_project: String(project),
          p_query: query,
          p_type: mime,
          p_sort: order,
          p_offset: index * pageSize,
        })
        .abortSignal(signal),
    ),
})
const open = useMutation({
  mutationFn: (value: { file: ProjectFile; download: boolean }) => signedUrl(value.file, value.download),
  onSuccess: (url, value) => {
    if (value.download) {
      const link = document.createElement('a')
      link.href = url
      link.rel = 'noopener noreferrer'
      link.click()
    } else {
      preview.value = { name: value.file.file_name, url }
    }
  },
})
const image = (mime: string) => mime.startsWith('image/') && PREVIEW_TYPES.includes(mime)
</script>

<template>
  <div class="h-full overflow-y-auto p-3 sm:p-5">
    <section class="mx-auto max-w-5xl space-y-3">
      <h1 class="text-lg font-semibold">{{ t('Project files') }}</h1>
      <div class="flex flex-wrap gap-2">
        <UiInput
          v-model="search"
          type="search"
          maxlength="120"
          class="min-w-40 flex-1"
          :placeholder="t('Search file names')"
          :aria-label="t('Search file names')"
        />
        <UiSelect v-model="type" :aria-label="t('File type')">
          <option value="">{{ t('All file types') }}</option>
          <option v-for="kind in kinds" :key="kind.mime" :value="kind.mime">{{ kind.label }}</option>
        </UiSelect>
        <UiSelect v-model="sort" :aria-label="t('Sort')">
          <option value="newest">{{ t('Newest first') }}</option>
          <option value="oldest">{{ t('Oldest first') }}</option>
          <option value="name">{{ t('File name') }}</option>
          <option value="size">{{ t('Largest first') }}</option>
        </UiSelect>
      </div>
      <ErrorState v-if="read.error.value" :error="read.error.value" @retry="read.refetch()" />
      <UiSkeleton v-else-if="read.isPending.value" class="h-28" />
      <ul v-else-if="read.data.value?.length" class="divide-y rounded-xl bg-surface shadow-card">
        <li v-for="file in read.data.value.slice(0, pageSize)" :key="file.id" class="flex items-start gap-3 px-3 py-2">
          <div class="min-w-0 flex-1">
            <p class="break-words font-medium">{{ file.file_name }}</p>
            <p class="text-xs text-subtle">
              {{ file.mime_type }} · {{ formatBytes(file.size_bytes) }} · {{ formatDate(file.created_at, dateStyle) }}
              <template v-if="file.uploader_name"> · {{ file.uploader_name }}</template>
            </p>
            <NuxtLink
              :to="{ query: { ...$route.query, task: file.task_id } }"
              class="break-words text-xs text-primary hover:underline"
            >
              {{ taskKey(board.project.key, file.task_number) }} {{ file.task_title }}
            </NuxtLink>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <UiButton
              v-if="image(file.mime_type)"
              variant="ghost"
              size="icon"
              :disabled="open.isPending.value"
              :aria-label="t('Preview {name}', { name: file.file_name })"
              @click="open.mutate({ file, download: false })"
            >
              <Eye />
            </UiButton>
            <UiButton
              variant="ghost"
              size="icon"
              :disabled="open.isPending.value"
              :aria-label="t('Download {name}', { name: file.file_name })"
              @click="open.mutate({ file, download: true })"
            >
              <Download />
            </UiButton>
          </div>
        </li>
      </ul>
      <EmptyState v-else :icon="FolderOpen" :title="t('No matching files')" />
      <div v-if="page || (read.data.value?.length ?? 0) > pageSize" class="flex gap-2">
        <UiButton size="sm" :disabled="!page" @click="page--">{{ t('Previous page') }}</UiButton>
        <UiButton size="sm" :disabled="(read.data.value?.length ?? 0) <= pageSize" @click="page++">{{
          t('Next page')
        }}</UiButton>
      </div>
    </section>
    <UiDialog :open="!!preview" :title="preview?.name ?? ''" wide @update:open="preview = null">
      <img v-if="preview" :src="preview.url" :alt="preview.name" class="mx-auto max-h-[60vh] rounded-md" />
    </UiDialog>
  </div>
</template>
