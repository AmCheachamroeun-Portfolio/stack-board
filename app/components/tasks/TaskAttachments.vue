<script setup lang="ts">
import { Download, Eye, FileText, Image as ImageIcon, Paperclip, Trash2 } from '@lucide/vue'
import { toast } from 'vue-sonner'
import { ATTACHMENT_TYPES } from '#shared/constants'
import type { Attachment, TaskDetail } from '#shared/types/models'
import { formatBytes } from '#shared/utils/files'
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
const previewable = (file: Attachment) => file.mime_type.startsWith('image/') || file.mime_type === 'application/pdf'

async function choose(list: FileList | null) {
  for (const file of Array.from(list ?? [])) await files.upload.mutateAsync(file).catch(() => {})
  if (picker.value) picker.value.value = ''
}
async function open(file: Attachment, download: boolean) {
  try {
    const url = await files.signedUrl(file, download)
    if (!download && file.mime_type.startsWith('image/')) preview.value = { file, url }
    else window.open(url, '_blank', 'noopener,noreferrer')
  } catch (error) {
    toast.error(toMessage(error, 'The file could not be opened.'))
  }
}
async function remove(file: Attachment) {
  if (
    await confirm({
      title: 'Delete attachment?',
      description: `${file.file_name} is removed for everyone.`,
      confirmLabel: 'Delete',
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
    @drop.prevent="board.can_edit && choose($event.dataTransfer?.files ?? null)"
  >
    <h3 id="files-heading" class="text-xs font-semibold">Attachments</h3>
    <ul class="mt-1">
      <li v-for="file in task.attachments" :key="file.id" class="flex items-center gap-2 py-1">
        <component
          :is="file.mime_type.startsWith('image/') ? ImageIcon : FileText"
          class="size-4 text-subtle"
          aria-hidden="true"
        />
        <span class="min-w-0 flex-1 truncate">{{ file.file_name }}</span>
        <span class="text-[0.6875rem] text-subtle">{{ formatBytes(file.size_bytes) }}</span>
        <UiButton
          v-if="previewable(file)"
          variant="ghost"
          size="icon-sm"
          :aria-label="`Preview ${file.file_name}`"
          @click="open(file, false)"
          ><Eye
        /></UiButton>
        <UiButton variant="ghost" size="icon-sm" :aria-label="`Download ${file.file_name}`" @click="open(file, true)"
          ><Download
        /></UiButton>
        <UiButton
          v-if="board.can_edit && (board.can_manage || file.uploader_id === tasks.userId.value)"
          variant="ghost"
          size="icon-sm"
          :aria-label="`Delete ${file.file_name}`"
          @click="remove(file)"
          ><Trash2
        /></UiButton>
      </li>
    </ul>
    <p v-if="!task.attachments.length && !board.can_edit" class="text-xs text-subtle">None.</p>
    <div v-if="files.progress.value !== null" class="my-1.5">
      <ProgressBar :value="files.progress.value" label="Upload progress" />
      <p class="mt-0.5 text-[0.6875rem] text-subtle" role="status">Uploading… {{ files.progress.value }}%</p>
    </div>
    <template v-if="board.can_edit">
      <input
        ref="picker"
        type="file"
        multiple
        class="sr-only"
        :accept="Object.keys(ATTACHMENT_TYPES).join(',')"
        aria-label="Choose files to attach"
        tabindex="-1"
        @change="choose(($event.target as HTMLInputElement).files)"
      />
      <UiButton variant="ghost" size="sm" :disabled="files.upload.isPending.value" @click="picker?.click()"
        ><Paperclip />Attach file <span class="text-subtle">or drop here · 10 MB max</span></UiButton
      >
    </template>
    <UiDialog :open="!!preview" :title="preview?.file.file_name ?? ''" wide @update:open="preview = null">
      <img v-if="preview" :src="preview.url" :alt="preview.file.file_name" class="mx-auto max-h-[60vh] rounded-md" />
    </UiDialog>
  </section>
</template>
