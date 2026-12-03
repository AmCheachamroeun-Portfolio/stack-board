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

/** Leading bytes each declared type must start with. Text formats have no signature and are checked for binary data. */
const SIGNATURES: Record<string, number[][]> = {
  'image/png': [[0x89, 0x50, 0x4e, 0x47]],
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/gif': [[0x47, 0x49, 0x46, 0x38]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]],
  'application/pdf': [[0x25, 0x50, 0x44, 0x46]],
  'application/msword': [[0xd0, 0xcf, 0x11, 0xe0]],
  'application/vnd.ms-excel': [[0xd0, 0xcf, 0x11, 0xe0]],
}
const ZIP = [
  [0x50, 0x4b, 0x03, 0x04],
  [0x50, 0x4b, 0x05, 0x06],
]
const isZip = (type: string) => type === 'application/zip' || type.startsWith('application/vnd.openxmlformats')

export function matchesType(type: string, head: Uint8Array) {
  if (type.startsWith('text/')) return !head.includes(0)
  const expected = isZip(type) ? ZIP : SIGNATURES[type]
  if (!expected) return false
  if (!expected.some((bytes) => bytes.every((byte, i) => head[i] === byte))) return false
  // RIFF also holds audio and video; WebP names itself at byte 8.
  return type !== 'image/webp' || String.fromCharCode(...head.slice(8, 12)) === 'WEBP'
}

/**
 * Catches mislabelled and renamed files before they are uploaded. It runs in the browser, so it protects honest
 * users from mistakes; the bucket's type and size limits are what the server enforces.
 */
export async function contentProblem(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer())
  return matchesType(file.type, head) ? null : 'The file’s contents do not match its type.'
}
