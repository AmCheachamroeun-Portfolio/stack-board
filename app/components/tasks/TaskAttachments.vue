<script setup lang="ts">
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, ShieldQuestion, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { ATTACHMENT_TYPES } from '#shared/constants'
import type { Attachment, TaskDetail } from '#shared/types/models'
import { EXTENSION_TYPES, PREVIEW_TYPES, formatBytes } from '#shared/utils/files'
import { t } from '#shared/utils/i18n'
import { useProjectContext } from '~/features/projects/context'
import { useAttachments } from '~/features/tasks/attachments'

const props = defineProps<{ task: TaskDetail }>()
const { projectId, board, tasks } = useProjectContext()
const files = useAttachments(
  projectId,
  computed(() => board.value.project.workspace_id),
  computed(() => props.task.id),
)
const { confirm } = useConfirm()
const picker = ref<HTMLInputElement>()
const preview = ref<{ file: Attachment; url: string } | null>(null)
const accept = [...Object.keys(ATTACHMENT_TYPES), ...Object.keys(EXTENSION_TYPES).map((e) => `.${e}`)].join(',')

/** A new file the server has not read yet. Files from before the check existed are not in this state. */
const unchecked = (file: Attachment) => file.check_status === 'pending'
const mine = (file: Attachment) => file.uploader_id === tasks.userId.value
const openable = (file: Attachment) => !unchecked(file) || mine(file)
const previewable = (file: Attachment) => !unchecked(file) && PREVIEW_TYPES.includes(file.mime_type)

let stopped = false
async function choose(list: FileList | null) {
  stopped = false
  for (const file of Array.from(list ?? [])) {
    if (stopped) break
    await files.upload.mutateAsync(file).catch(() => {})
  }
  if (picker.value) picker.value.value = ''
}
function cancel() {
  stopped = true
  files.cancel()
}
async function open(file: Attachment, download: boolean) {
  try {
    const url = await files.signedUrl(file, download)
    if (!download && file.mime_type.startsWith('image/')) preview.value = { file, url }
    else window.open(url, '_blank', 'noopener,noreferrer')
  } catch (error) {
    toast.error(toMessage(error, t('The file could not be opened.')))
  }
}
async function remove(file: Attachment) {
  if (
    await confirm({
      title: t('Delete attachment?'),
      description: t('{name} is removed for everyone.', { name: file.file_name }),
      confirmLabel: t('Delete'),
      destructive: true,
    })
  )
    files.remove.mutate(file)
}
</script>

<template>
  <section
    aria-labelledby="files-heading"
    @dragover.prevent
    @drop.prevent="board.can_edit && !files.upload.isPending.value && choose($event.dataTransfer?.files ?? null)"
  >
    <h3 id="files-heading" class="text-xs font-semibold">{{ t('Attachments') }}</h3>
    <ul class="mt-1">
      <li v-for="file in task.attachments" :key="file.id" class="flex items-center gap-2 py-1">
        <component
          :is="file.mime_type.startsWith('image/') ? ImageIcon : FileText"
          class="size-4 shrink-0 text-subtle"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1">
          <span class="block truncate" :title="file.file_name">{{ file.file_name }}</span>
          <span v-if="unchecked(file)" class="flex items-center gap-1 text-[0.6875rem] text-warning">
            <ShieldQuestion class="size-3" aria-hidden="true" />
            {{ mine(file) ? t('Not checked yet. Only you can open it.') : t('Waiting to be checked.') }}
            <button
              v-if="mine(file)"
              type="button"
              class="underline underline-offset-2 disabled:opacity-50"
              :disabled="files.check.isPending.value"
              :aria-label="t('Check {name} again', { name: file.file_name })"
              @click="files.check.mutate(file)"
            >
              {{ t('Check again') }}
            </button>
          </span>
        </span>
        <span class="text-[0.6875rem] text-subtle">{{ formatBytes(file.size_bytes) }}</span>
        <UiButton
          v-if="previewable(file)"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('Preview {name}', { name: file.file_name })"
          @click="open(file, false)"
          ><Eye
        /></UiButton>
        <UiButton
          v-if="openable(file)"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('Download {name}', { name: file.file_name })"
          @click="open(file, true)"
          ><Download
        /></UiButton>
        <UiButton
          v-if="board.can_edit && (board.can_manage || mine(file))"
          variant="ghost"
          size="icon-sm"
          :aria-label="t('Delete {name}', { name: file.file_name })"
          @click="remove(file)"
          ><Trash2
        /></UiButton>
      </li>
    </ul>
    <p v-if="!task.attachments.length && !board.can_edit" class="text-xs text-subtle">{{ t('None.') }}</p>
    <div v-if="files.current.value" class="my-1.5">
      <ProgressBar :value="files.current.value.percent" :label="t('Upload progress')" />
      <div class="mt-0.5 flex items-center justify-between gap-2">
        <p class="min-w-0 truncate text-[0.6875rem] text-subtle" role="status">
          <template v-if="files.current.value.stage === 'checking'">{{
            t('Checking {name}…', { name: files.current.value.name })
          }}</template>
          <template v-else>{{
            t('Uploading {name} ({size})… {percent}%', {
              name: files.current.value.name,
              size: formatBytes(files.current.value.size),
              percent: files.current.value.percent,
            })
          }}</template>
        </p>
        <UiButton v-if="files.current.value.stage === 'uploading'" variant="ghost" size="sm" @click="cancel">{{
          t('Cancel upload')
        }}</UiButton>
      </div>
    </div>
    <template v-if="board.can_edit">
      <input
        ref="picker"
        type="file"
        multiple
        class="sr-only"
        :accept="accept"
        :aria-label="t('Choose files to attach')"
        tabindex="-1"
        @change="choose(($event.target as HTMLInputElement).files)"
      />
      <UiButton variant="ghost" size="sm" :disabled="files.upload.isPending.value" @click="picker?.click()"
        ><Paperclip />{{ t('Attach file') }}
        <span class="text-subtle">{{ t('or drop here · 10 MB max') }}</span></UiButton
      >
    </template>
    <UiDialog :open="!!preview" :title="preview?.file.file_name ?? ''" wide @update:open="preview = null">
      <img v-if="preview" :src="preview.url" :alt="preview.file.file_name" class="mx-auto max-h-[60vh] rounded-md" />
    </UiDialog>
  </section>
</template>
