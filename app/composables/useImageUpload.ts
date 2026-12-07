import { t } from '#shared/utils/i18n'
import { AVATAR_TYPES, MAX_AVATAR_BYTES } from '#shared/constants'
import { contentProblem, safeFileName } from '#shared/utils/files'

/** Uploads a profile photo or workspace logo under a folder the storage policy lets the caller write. */
export function useImageUpload() {
  const db = useDb()
  return async function upload(file: File, folder: `users/${string}` | `workspaces/${string}`) {
    if (!AVATAR_TYPES.includes(file.type))
      throw Object.assign(new Error(t('Choose a PNG, JPEG or WebP image.')), { code: 'P0001' })
    if (file.size > MAX_AVATAR_BYTES)
      throw Object.assign(new Error(t('Images can be at most 2 MB.')), { code: 'P0001' })
    const problem = await contentProblem(file)
    if (problem) throw Object.assign(new Error(problem), { code: 'P0001' })
    const path = `${folder}/${crypto.randomUUID()}-${safeFileName(file.name)}`
    const { error } = await db.storage
      .from('avatars')
      .upload(path, file, { contentType: file.type, cacheControl: '31536000' })
    if (error) throw error
    return {
      path,
      /** Call after the new path is saved, so a failed save never leaves a broken picture. */
      removeOld: async (old: string | null | undefined) => {
        if (old) await db.storage.from('avatars').remove([old])
      },
    }
  }
}
