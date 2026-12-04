import { describe, expect, it, vi } from 'vitest'
import { ATTACHMENT_TYPES } from '../../shared/constants'
import {
  EXTENSION_TYPES,
  attachmentType,
  displayFileName,
  inspectAttachment,
  safeFileName,
  validateAttachment,
} from '../../shared/utils/files'
import { checkAttachment } from '../../server/utils/attachments'

const bytes = (...values: number[]) => new Uint8Array(values)
const text = (value: string) => new TextEncoder().encode(value)
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a)

describe('attachment types', () => {
  it('lets the extension decide, whatever the browser said', () => {
    expect(attachmentType({ name: 'figures.CSV', type: 'application/vnd.ms-excel' })).toBe('text/csv')
    expect(attachmentType({ name: 'notes.md', type: '' })).toBe('text/markdown')
    expect(attachmentType({ name: 'photo.jpeg', type: 'image/jpeg' })).toBe('image/jpeg')
    expect(attachmentType({ name: 'README', type: 'text/plain' })).toBe('text/plain')
  })

  it('refuses kinds that are not listed, even when labelled as one that is', () => {
    for (const name of ['page.html', 'drawing.svg', 'run.exe', 'script.js', 'a.constructor'])
      expect(attachmentType({ name, type: 'text/plain' })).toBeNull()
    expect(validateAttachment({ name: 'page.html', type: 'text/plain', size: 5 })).toBe(
      'That file type is not supported.',
    )
    expect(attachmentType({ name: 'blob', type: 'text/html' })).toBeNull()
  })

  it('only maps extensions onto types the bucket accepts', () => {
    for (const type of Object.values(EXTENSION_TYPES)) expect(ATTACHMENT_TYPES[type]).toBeTruthy()
    for (const extension of Object.values(ATTACHMENT_TYPES)) expect(EXTENSION_TYPES[extension]).toBeTruthy()
  })

  it('takes disguises out of names without damaging other languages', () => {
    expect(displayFileName('invoice‮gpj.exe')).toBe('invoicegpj.exe')
    expect(displayFileName('../../etc/passwd')).toBe('....etcpasswd')
    expect(displayFileName('របាយការណ៍ (final).pdf')).toBe('របាយការណ៍ (final).pdf')
    expect(displayFileName('\u0000\u0007')).toBe('file')
    expect(displayFileName(`${'a'.repeat(300)}.pdf`)).toHaveLength(200)
  })

  it('keeps storage names within what the database accepts', () => {
    for (const name of ['a b?#%.txt', '../..', 'ខ្មែរ.markdown', `${'x'.repeat(400)}.docx`])
      expect(`0d4f2c7e-5f7a-4f55-9a4c-0b1d2c3e4f50-${safeFileName(name)}`).toMatch(/^[A-Za-z0-9._-]{1,200}$/)
  })
})

describe('the server check', () => {
  const ok = { name: 'a.png', mime: 'image/png', storedType: 'image/png', bytes: PNG }

  it('accepts a file that is what it says', () => {
    expect(inspectAttachment(ok)).toBeNull()
    expect(
      inspectAttachment({
        name: 'a.txt',
        mime: 'text/plain',
        storedType: 'text/plain;charset=UTF-8',
        bytes: text('hi'),
      }),
    ).toBeNull()
  })

  it.each([
    ['an empty file', { bytes: bytes() }, 'The file is empty.'],
    ['an oversized file', { bytes: new Uint8Array(10 * 1024 * 1024 + 1) }, 'Files must be 10 MB or smaller.'],
    ['an unlisted type', { mime: 'text/html', storedType: 'text/html' }, 'That file type is not supported.'],
    ['a misleading extension', { name: 'a.pdf' }, 'The file extension does not match its type.'],
    [
      'a different stored label',
      { storedType: 'text/html' },
      'The stored file is labelled differently from its record.',
    ],
    ['the wrong signature', { bytes: text('<script>') }, 'The file contents do not match its type.'],
  ])('refuses %s', (_, change, reason) => {
    expect(inspectAttachment({ ...ok, ...change })).toBe(reason)
  })

  it('reads the whole of a text file, not only its start', () => {
    const body = new Uint8Array(9000).fill(65)
    body[8000] = 0
    expect(inspectAttachment({ name: 'a.txt', mime: 'text/plain', storedType: 'text/plain', bytes: body })).toBe(
      'The file contents do not match its type.',
    )
  })

  it('answers in ASCII, which an HTTP status line can carry', () => {
    const reason = inspectAttachment({ ...ok, bytes: text('x') })!
    expect(/^[\x20-\x7E]+$/.test(reason)).toBe(true)
  })
})

describe('releasing a stored file', () => {
  const file = {
    id: 'f1',
    storage_path: 'w/p/t/a.png',
    file_name: 'a.png',
    mime_type: 'image/png',
    created_at: new Date().toISOString(),
  }
  function admin(download: { data: Blob | null; error: unknown }, exists = true) {
    const writes: string[] = []
    const remove = vi.fn(async () => ({ error: null }))
    const query = (kind: string) => {
      writes.push(kind)
      const chain = { eq: () => chain, then: (done: (v: unknown) => void) => done({ error: null }) }
      return chain
    }
    const client = {
      storage: { from: () => ({ download: async () => download, exists: async () => ({ data: exists }), remove }) },
      from: () => ({ update: () => query('release'), delete: () => query('delete') }),
    }
    return { client: client as unknown as Parameters<typeof checkAttachment>[0], writes, remove }
  }

  it('releases a good file', async () => {
    const { client, writes, remove } = admin({ data: new Blob([PNG], { type: 'image/png' }), error: null })
    expect(await checkAttachment(client, file)).toEqual({ status: 'passed' })
    expect(writes).toEqual(['release'])
    expect(remove).not.toHaveBeenCalled()
  })

  it('removes the record and then the object of a bad one', async () => {
    const { client, writes, remove } = admin({ data: new Blob(['<html>'], { type: 'image/png' }), error: null })
    expect(await checkAttachment(client, file)).toEqual({
      status: 'rejected',
      reason: 'The file contents do not match its type.',
    })
    expect(writes).toEqual(['delete'])
    expect(remove).toHaveBeenCalledWith(['w/p/t/a.png'])
  })

  it('keeps waiting when storage cannot be read', async () => {
    const { client, writes } = admin({ data: null, error: new Error('timeout') }, false)
    expect(await checkAttachment(client, file)).toEqual({ status: 'pending' })
    expect(writes).toEqual([])
  })

  it('gives up only on an object that is certainly missing a day later', async () => {
    const later = Date.parse(file.created_at) + 25 * 3_600_000
    const present = admin({ data: null, error: new Error('timeout') }, true)
    expect((await checkAttachment(present.client, file, later)).status).toBe('pending')
    const missing = admin({ data: null, error: new Error('missing') }, false)
    expect((await checkAttachment(missing.client, file, later)).status).toBe('rejected')
  })
})
