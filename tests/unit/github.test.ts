import { describe, expect, it } from 'vitest'
import { linkReference, parseGitHubUrl, parseRepository } from '#shared/utils/github'

const summary = (input: string) => {
  const r = parseGitHubUrl(input)
  return r && `${r.kind} ${r.url}`
}

describe('GitHub addresses', () => {
  it.each([
    ['https://github.com/acme/web', 'repository https://github.com/acme/web'],
    ['  https://github.com/acme/web.git/  ', 'repository https://github.com/acme/web'],
    ['https://github.com/acme/web/issues/7', 'issue https://github.com/acme/web/issues/7'],
    ['http://www.GitHub.com/acme/web/pull/12/files?diff=split#r1', 'pull_request https://github.com/acme/web/pull/12'],
    ['https://github.com/acme/web/pull/12/commits/ABCDEF1', 'commit https://github.com/acme/web/commit/abcdef1'],
    ['https://github.com/acme/web/commit/ABCDEF1234567', 'commit https://github.com/acme/web/commit/abcdef1234567'],
    ['https://github.com/acme/web/tree/feature/login', 'branch https://github.com/acme/web/tree/feature/login'],
    ['https://github.com/acme/web/releases/tag/v1.2.0', 'release https://github.com/acme/web/releases/tag/v1.2.0'],
  ])('reads %s', (input, expected) => expect(summary(input)).toBe(expected))

  it.each([
    'javascript:alert(1)',
    'https://evil.example/github.com/a/b',
    'https://github.com.evil.example/a/b',
    'https://user@github.com/a/b',
    'https://github.com:8443/a/b',
    'https://github.com/acme',
    'https://github.com/acme/web/settings',
    'https://github.com/acme/web/issues/abc',
    'https://github.com/acme/web/tree/../../other',
    'https://github.com/acme/web/tree/%2E%2E/x',
    'https://github.com/acme//web',
    'https://github.com/acme/web/tree/a"onmouseover=1',
    'https://github.com/-bad/web',
    `https://github.com/acme/web/tree/${'a'.repeat(201)}`,
    'github.com/acme/web',
  ])('refuses %s', (input) => expect(parseGitHubUrl(input)).toBeNull())

  it('accepts the short form for repositories only', () => {
    expect(parseRepository('acme/web')?.url).toBe('https://github.com/acme/web')
    expect(parseRepository('https://github.com/acme/web/issues/1')).toBeNull()
    expect(parseRepository('acme')).toBeNull()
  })

  it('names what a link points at', () => {
    const name = (url: string) => linkReference(parseGitHubUrl(url)!)
    expect(name('https://github.com/acme/web/pull/12')).toBe('acme/web#12')
    expect(name('https://github.com/acme/web/commit/abcdef1234567')).toBe('acme/web@abcdef1')
    expect(name('https://github.com/acme/web/tree/fix%2312')).toBe('acme/web fix#12')
    expect(name('https://github.com/acme/web')).toBe('acme/web')
  })
})
