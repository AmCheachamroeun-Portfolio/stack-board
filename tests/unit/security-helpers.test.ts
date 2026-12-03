import { describe, expect, it } from 'vitest'
import { MAX_ATTACHMENT_BYTES } from '#shared/constants'
import { formatBytes, safeFileName, validateAttachment } from '#shared/utils/files'
import { safeRedirect } from '#shared/utils/redirect'
import { docToText, isSafeUrl, textToDoc } from '#shared/utils/richtext'

describe('safeRedirect', () => {
  it('keeps same-origin paths', () => {
    expect(safeRedirect('/p/1/board?task=2')).toBe('/p/1/board?task=2')
  })
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '/login', 42, null])(
    'rejects %s',
    (value) => {
      expect(safeRedirect(value)).toBe('/')
    },
  )
})

describe('rich text', () => {
  it('only allows ordinary link schemes', () => {
    expect(isSafeUrl('https://example.com')).toBe(true)
    expect(isSafeUrl('mailto:a@example.com')).toBe(true)
    expect(isSafeUrl('javascript:alert(1)')).toBe(false)
    expect(isSafeUrl('data:text/html,x')).toBe(false)
    expect(isSafeUrl('//evil.example')).toBe(false)
  })
  it('extracts searchable text including mentions', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Hi ' },
            { type: 'mention', attrs: { label: 'Dara' } },
          ],
        },
      ],
    }
    expect(docToText(doc).trim()).toBe('Hi @Dara')
    expect(docToText(textToDoc('one\ntwo'))).toBe('one\ntwo\n')
    expect(docToText(null)).toBe('')
  })
})

describe('uploads', () => {
  it('makes storage names path safe', () => {
    expect(safeFileName('../../etc/passwd')).not.toContain('/')
    expect(safeFileName('Quarterly report (final).PDF')).toBe('Quarterly-report-final.pdf')
    expect(safeFileName('***')).toBe('file')
  })
  it('enforces type and size', () => {
    expect(validateAttachment({ type: 'image/png', size: 10 })).toBeNull()
    expect(validateAttachment({ type: 'image/svg+xml', size: 10 })).toMatch(/not supported/)
    expect(validateAttachment({ type: 'text/html', size: 10 })).toMatch(/not supported/)
    expect(validateAttachment({ type: 'image/png', size: 0 })).toMatch(/empty/)
    expect(validateAttachment({ type: 'image/png', size: MAX_ATTACHMENT_BYTES + 1 })).toMatch(/10 MB/)
  })
  it('formats sizes', () => {
    expect([formatBytes(512), formatBytes(2048), formatBytes(3 * 1024 * 1024)]).toEqual(['512 B', '2 KB', '3.0 MB'])
  })
})
