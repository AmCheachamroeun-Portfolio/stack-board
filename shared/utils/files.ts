import { msg, t } from './i18n'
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

const OFFICE = 'application/vnd.openxmlformats-officedocument'
/** The type each accepted extension stands for. */
export const EXTENSION_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jfif: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  pdf: 'application/pdf',
  txt: 'text/plain',
  text: 'text/plain',
  log: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  markdown: 'text/markdown',
  zip: 'application/zip',
  doc: 'application/msword',
  docx: `${OFFICE}.wordprocessingml.document`,
  xls: 'application/vnd.ms-excel',
  xlsx: `${OFFICE}.spreadsheetml.sheet`,
  pptx: `${OFFICE}.presentationml.presentation`,
}
/** Types a browser can show without running anything. */
export const PREVIEW_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']

export function extensionOf(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

/**
 * The type to declare for a file. The extension decides, because browsers disagree: Windows reports .csv as an
 * Excel file and often gives .md no type at all. Null when the file is not an accepted kind.
 */
export function attachmentType(file: { name?: string; type: string }) {
  const extension = extensionOf(file.name ?? '')
  if (extension) return Object.hasOwn(EXTENSION_TYPES, extension) ? EXTENSION_TYPES[extension]! : null
  return Object.hasOwn(ATTACHMENT_TYPES, file.type) ? file.type : null
}

/** Removes path separators, control characters and direction marks that can disguise a file's real ending. */
export function displayFileName(name: string) {
  // eslint-disable-next-line no-control-regex
  const clean = name.replace(/[\u0000-\u001F\u007F-\u009F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069/\\]/g, '').trim()
  return clean.slice(-200) || 'file'
}

export function validateAttachment(file: { name?: string; type: string; size: number }) {
  if (!attachmentType(file)) return t('That file type is not supported.')
  if (file.size === 0) return t('The file is empty.')
  if (file.size > MAX_ATTACHMENT_BYTES) return t('Files must be 10 MB or smaller.')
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
 * Catches mislabelled and renamed files before they are uploaded. It runs in the browser, so it only saves honest
 * users a wasted upload. The server repeats the check on the stored bytes with inspectAttachment.
 */
export async function contentProblem(file: Blob, type = file.type) {
  const head = new Uint8Array(await file.slice(0, 4096).arrayBuffer())
  return matchesType(type, head) ? null : t('The file’s contents do not match its type.')
}

/**
 * The server's check of a stored file: why it is refused, or null. Matching a signature shows a file is the kind
 * it claims to be. It does not show that the file is safe to open. Messages are plain ASCII because they travel
 * in an HTTP status line.
 */
export function inspectAttachment(file: { name: string; mime: string; storedType: string; bytes: Uint8Array }) {
  const { name, mime, storedType, bytes } = file
  if (!bytes.length) return msg('The file is empty.')
  if (bytes.length > MAX_ATTACHMENT_BYTES) return msg('Files must be 10 MB or smaller.')
  if (!Object.hasOwn(ATTACHMENT_TYPES, mime)) return msg('That file type is not supported.')
  const extension = extensionOf(name)
  if (extension && EXTENSION_TYPES[extension] !== mime) return msg('The file extension does not match its type.')
  // The stored label is what a browser is told when the file is opened.
  if (storedType && storedType.split(';')[0]!.trim().toLowerCase() !== mime)
    return msg('The stored file is labelled differently from its record.')
  return matchesType(mime, bytes) ? null : msg('The file contents do not match its type.')
}
