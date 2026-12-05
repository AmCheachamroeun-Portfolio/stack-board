import { t } from '#shared/utils/i18n'
import { useMutation } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import type { Attachment } from '#shared/types/models'
import { attachmentType, contentProblem, displayFileName, safeFileName, validateAttachment } from '#shared/utils/files'
import { useBoardSync } from './sync'

export type CheckOutcome = 'passed' | 'unchecked' | 'pending'

export function useAttachments(projectId: Ref<string>, workspaceId: Ref<string>, taskId: Ref<string>) {
  const db = useDb()
  const supabase = useRuntimeConfig().public.supabase
  const sync = useBoardSync(projectId)
  const { announce } = useProjectChannel()
  /** An attachment only changes its own card and task panel. */
  function refresh() {
    announce(projectId.value, [taskId.value])
    sync.queue({ ids: [taskId.value] })
    return sync.flush()
  }
  const current = ref<{ name: string; size: number; percent: number; stage: 'uploading' | 'checking' } | null>(null)
  const bucket = () => db.storage.from('attachments')
  let abort: AbortController | null = null

  /** XMLHttpRequest rather than fetch: it is the only way to report upload progress. */
  async function put(path: string, file: File, type: string, signal: AbortSignal) {
    const { data } = await db.auth.getSession()
    if (!data.session) throw Object.assign(new Error(t('Your session has expired. Sign in again.')), { code: 'P0001' })
    signal.throwIfAborted()
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${supabase.url}/storage/v1/object/attachments/${path}`)
      xhr.setRequestHeader('authorization', `Bearer ${data.session!.access_token}`)
      xhr.setRequestHeader('apikey', supabase.key)
      xhr.setRequestHeader('content-type', type)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && current.value) current.value.percent = Math.round((e.loaded / e.total) * 100)
      }
      xhr.onload = () =>
        xhr.status < 300 ? resolve() : reject(Object.assign(new Error(t('Upload was rejected.')), { code: 'P0001' }))
      xhr.onerror = () => reject(new Error('Failed to fetch'))
      xhr.onabort = () => reject(signal.reason)
      signal.addEventListener('abort', () => xhr.abort(), { once: true })
      xhr.send(file)
    })
  }

  /**
   * Asks the server to read the stored file and release it to the rest of the project. A refusal throws; anything
   * that only prevents the check leaves the file waiting, and it can be asked again.
   */
  async function requestCheck(id: string): Promise<CheckOutcome> {
    try {
      const result = await $fetch<{ status: CheckOutcome }>('/api/attachments/verify', { method: 'POST', body: { id } })
      return result.status
    } catch (error) {
      const failure = error as { statusCode?: number; data?: { statusMessage?: string } }
      if (failure.statusCode === 422) throw error
      return 'pending'
    }
  }
  const waiting = (name: string) =>
    toast.info(t('{name} is uploaded but not checked yet.', { name }), {
      description: t('Only you can open it until the check succeeds.'),
    })

  const upload = useMutation({
    mutationFn: async (file: File): Promise<'done' | 'cancelled'> => {
      const type = attachmentType(file)
      const problem = validateAttachment(file) ?? (await contentProblem(file, type!))
      if (problem) throw Object.assign(new Error(problem), { code: 'P0001' })
      const path = `${workspaceId.value}/${projectId.value}/${taskId.value}/${crypto.randomUUID()}-${safeFileName(file.name)}`
      const name = displayFileName(file.name)
      const controller = new AbortController()
      abort = controller
      current.value = { name, size: file.size, percent: 0, stage: 'uploading' }
      try {
        await put(path, file, type!, controller.signal)
        controller.signal.throwIfAborted()
      } catch (error) {
        if (!controller.signal.aborted) throw error
        await bucket().remove([path]) // in case the bytes arrived before the request was stopped
        return 'cancelled'
      }
      const { data, error } = await db
        .from('attachments')
        .insert({
          task_id: taskId.value,
          project_id: projectId.value,
          storage_path: path,
          file_name: name,
          mime_type: type!,
          size_bytes: file.size,
        })
        .select('id')
        .single()
      if (error) {
        await bucket().remove([path]) // never leave an object without a record
        throw error
      }
      current.value = { name, size: file.size, percent: 100, stage: 'checking' }
      if ((await requestCheck(data.id)) === 'pending') waiting(name)
      return 'done'
    },
    onSettled: () => {
      current.value = null
      abort = null
      return refresh()
    },
  })
  const cancel = () => abort?.abort()

  const check = useMutation({
    mutationFn: async (file: Attachment) => {
      if ((await requestCheck(file.id)) === 'pending') waiting(file.file_name)
    },
    onSettled: refresh,
  })

  const remove = useMutation({
    mutationFn: async (file: Attachment) => {
      // Record first: storage refuses to remove an object while a record points at it. The deletion is also
      // queued in the database, so a failure here only delays the cleanup.
      await affected(db.from('attachments').delete().eq('id', file.id).select('id'))
      await bucket().remove([file.storage_path])
    },
    onSettled: refresh,
  })

  return { upload, cancel, check, remove, signedUrl: useAttachmentLink(), current }
}

/** Short-lived links only. The private bucket checks permissions before signing. */
export function useAttachmentLink() {
  const db = useDb()
  return async (file: Pick<Attachment, 'storage_path' | 'file_name'>, download: boolean) => {
    const { data, error } = await db.storage.from('attachments').createSignedUrl(
      file.storage_path,
      60,
      download ? { download: file.file_name } : undefined,
    )
    if (error) throw error
    return data.signedUrl
  }
}
