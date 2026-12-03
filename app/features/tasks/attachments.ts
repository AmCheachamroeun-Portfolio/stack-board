import { useMutation } from '@tanstack/vue-query'
import type { Attachment } from '#shared/types/models'
import { contentProblem, safeFileName, validateAttachment } from '#shared/utils/files'
import { useBoardSync } from './sync'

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
  const progress = ref<number | null>(null)
  const bucket = () => db.storage.from('attachments')

  /** XMLHttpRequest rather than fetch: it is the only way to report upload progress. */
  async function put(path: string, file: File) {
    const { data } = await db.auth.getSession()
    if (!data.session) throw new Error('Your session has expired. Sign in again.')
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest()
      xhr.open('POST', `${supabase.url}/storage/v1/object/attachments/${path}`)
      xhr.setRequestHeader('authorization', `Bearer ${data.session!.access_token}`)
      xhr.setRequestHeader('apikey', supabase.key)
      xhr.setRequestHeader('content-type', file.type)
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) progress.value = Math.round((e.loaded / e.total) * 100)
      }
      xhr.onload = () =>
        xhr.status < 300 ? resolve() : reject(Object.assign(new Error('Upload was rejected.'), { code: 'P0001' }))
      xhr.onerror = () => reject(new Error('Failed to fetch'))
      xhr.send(file)
    })
  }

  const upload = useMutation({
    mutationFn: async (file: File) => {
      const problem = validateAttachment(file) ?? (await contentProblem(file))
      if (problem) throw Object.assign(new Error(problem), { code: 'P0001' })
      const path = `${workspaceId.value}/${projectId.value}/${taskId.value}/${crypto.randomUUID()}-${safeFileName(file.name)}`
      progress.value = 0
      await put(path, file)
      const { error } = await db.from('attachments').insert({
        task_id: taskId.value,
        project_id: projectId.value,
        storage_path: path,
        file_name: file.name.slice(-200),
        mime_type: file.type,
        size_bytes: file.size,
      })
      if (error) {
        await bucket().remove([path]) // never leave an object without a record
        throw error
      }
    },
    onSettled: () => {
      progress.value = null
      return refresh()
    },
  })

  const remove = useMutation({
    mutationFn: async (file: Attachment) => {
      // Object first: the storage policy checks ownership, and a leftover row is visible and retryable.
      const { error } = await bucket().remove([file.storage_path])
      if (error) throw error
      await affected(db.from('attachments').delete().eq('id', file.id).select('id'))
    },
    onSettled: refresh,
  })

  /** Short-lived links only; the bucket is private. */
  async function signedUrl(file: Attachment, download: boolean) {
    const { data, error } = await bucket().createSignedUrl(
      file.storage_path,
      60,
      download ? { download: file.file_name } : undefined,
    )
    if (error) throw error
    return data.signedUrl
  }

  return { upload, remove, signedUrl, progress }
}
