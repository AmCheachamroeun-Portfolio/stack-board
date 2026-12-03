import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES } from '../constants'

/** Keeps a readable ASCII-safe name for storage keys; the original name is stored separately. */
export function safeFileName(name: string) {
  const dot = name.lastIndexOf('.')
  const stem = (dot > 0 ? name.slice(0, dot) : name)
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  const ext =
    dot > 0
      ? name
          .slice(dot + 1)
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 8)
      : ''
  return `${stem || 'file'}${ext ? `.${ext}` : ''}`
}

export function validateAttachment(file: { type: string; size: number }) {
  if (!ATTACHMENT_TYPES[file.type]) return 'That file type is not supported.'
  if (file.size === 0) return 'The file is empty.'
  if (file.size > MAX_ATTACHMENT_BYTES) return 'Files must be 10 MB or smaller.'
  return null
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
