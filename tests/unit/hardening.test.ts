import { describe, expect, it } from 'vitest'
import { addNonce, contentSecurityPolicy } from '#shared/utils/csp'
import { contentProblem, matchesType } from '#shared/utils/files'

const bytes = (...list: number[]) => new Uint8Array(list)
const ascii = (text: string) => new TextEncoder().encode(text)

describe('file contents', () => {
  it('accepts matching signatures', () => {
    expect(matchesType('image/png', bytes(0x89, 0x50, 0x4e, 0x47, 0x0d))).toBe(true)
    expect(matchesType('application/pdf', ascii('%PDF-1.7'))).toBe(true)
    expect(matchesType('image/webp', ascii('RIFF0000WEBPVP8 '))).toBe(true)
    expect(
      matchesType('application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes(0x50, 0x4b, 3, 4)),
    ).toBe(true)
    expect(matchesType('text/csv', ascii('a,b\n1,2'))).toBe(true)
  })
  it('rejects mislabelled files', () => {
    expect(matchesType('image/png', ascii('<html><script>'))).toBe(false)
    expect(matchesType('image/webp', ascii('RIFF0000WAVEfmt '))).toBe(false)
    expect(matchesType('text/plain', bytes(0x4d, 0x5a, 0, 0))).toBe(false)
    expect(matchesType('image/svg+xml', ascii('<svg>'))).toBe(false)
  })
  it('reads only the start of a file', async () => {
    expect(await contentProblem(new Blob(['%PDF-1.7 rest'], { type: 'application/pdf' }))).toBeNull()
    expect(await contentProblem(new Blob(['nope'], { type: 'application/pdf' }))).toMatch(/do not match/)
  })
})

describe('content security policy', () => {
  const policy = contentSecurityPolicy('abc', 'https://ref.supabase.co/')
  it('allows the project and its socket, and no inline script without the nonce', () => {
    expect(policy).toContain("script-src 'self' 'nonce-abc';")
    expect(policy).toContain("connect-src 'self' https://ref.supabase.co wss://ref.supabase.co;")
    expect(policy).not.toContain('unsafe-eval')
  })
  it('stays valid without a configured project', () =>
    expect(contentSecurityPolicy('n', '')).toContain("connect-src 'self';"))
  it('marks script tags only', () =>
    expect(addNonce('<script>a</script><script type="module" src="x"></script><scripted>', 'n')).toBe(
      '<script nonce="n">a</script><script nonce="n" type="module" src="x"></script><scripted>',
    ))
})
