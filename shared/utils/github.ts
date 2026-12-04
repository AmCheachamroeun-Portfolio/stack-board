import { msg } from './i18n'

/**
 * Reads GitHub addresses. The database makes the final decision (private.parse_github_url applies the same
 * rules); this copy lets a form say what it understood before anything is sent.
 */
export const LINK_KINDS = {
  repository: msg('Repository'),
  issue: msg('Issue'),
  pull_request: msg('Pull request'),
  commit: msg('Commit'),
  branch: msg('Branch'),
  release: msg('Release'),
} as const

export type LinkKind = keyof typeof LINK_KINDS

export interface GitHubRef {
  kind: LinkKind
  repo_owner: string
  repo_name: string
  reference: string | null
  url: string
}

const HOST = /^https?:\/\/(www\.)?github\.com\//i
const OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/
const REPO = /^[A-Za-z0-9._-]{1,100}$/
const NUMBER = /^[1-9][0-9]{0,8}$/
const SHA = /^[0-9a-f]{7,40}$/i

export function parseGitHubUrl(input: string): GitHubRef | null {
  const text = input.trim()
  // eslint-disable-next-line no-control-regex
  if (text.length > 500 || /[\s\u0000-\u001f\u007f\\]/.test(text) || !HOST.test(text)) return null
  const path = text
    .replace(HOST, '')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '')
  if (/(^|\/)(\/|$)/.test(path) || /(^|\/)(\.|%2e){1,2}(\/|$)/i.test(path)) return null
  const seg = path.split('/')
  const [owner = '', second = '', section, fourth = '', fifth, sixth = ''] = seg
  const repo = second.replace(/\.git$/i, '')
  if (seg.length < 2 || !OWNER.test(owner) || !REPO.test(repo) || repo === '.' || repo === '..') return null
  const base = `https://github.com/${owner}/${repo}`
  const n = seg.length
  const found = (kind: LinkKind, reference: string | null, tail: string): GitHubRef => ({
    kind,
    repo_owner: owner,
    repo_name: repo,
    reference,
    url: base + tail,
  })
  const named = (kind: 'branch' | 'release', reference: string, tail: string) =>
    reference.length > 200 || /[<>"'`{}|^]/.test(reference) ? null : found(kind, reference, tail + reference)

  if (n === 2) return found('repository', null, '')
  if (n >= 4 && section === 'pull' && NUMBER.test(fourth)) {
    if (n === 6 && fifth === 'commits' && SHA.test(sixth)) {
      const sha = sixth.toLowerCase()
      return found('commit', sha, `/commit/${sha}`)
    }
    if (n === 4 || (n === 5 && ['files', 'commits', 'checks'].includes(fifth!)))
      return found('pull_request', fourth, `/pull/${fourth}`)
    return null
  }
  if (n === 4 && section === 'issues' && NUMBER.test(fourth)) return found('issue', fourth, `/issues/${fourth}`)
  if (n === 4 && section === 'commit' && SHA.test(fourth)) {
    const sha = fourth.toLowerCase()
    return found('commit', sha, `/commit/${sha}`)
  }
  if (n >= 4 && section === 'tree') return named('branch', seg.slice(3).join('/'), '/tree/')
  if (n >= 5 && section === 'releases' && fourth === 'tag')
    return named('release', seg.slice(4).join('/'), '/releases/tag/')
  return null
}

/** A repository typed as an address or as the short "owner/name". */
export function parseRepository(input: string) {
  const text = input.trim()
  const parsed = parseGitHubUrl(/^[^/:]+\/[^/]+$/.test(text) ? `https://github.com/${text}` : text)
  return parsed?.kind === 'repository' ? parsed : null
}

const readable = (value: string) => {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** The short name of a linked thing: "owner/name#12", "owner/name@1a2b3c4", "owner/name feature/x". */
export function linkReference(link: Pick<GitHubRef, 'repo_owner' | 'repo_name' | 'reference'> & { kind: string }) {
  const repo = `${link.repo_owner}/${link.repo_name}`
  const ref = link.reference ?? ''
  if (link.kind === 'issue' || link.kind === 'pull_request') return `${repo}#${ref}`
  if (link.kind === 'commit') return `${repo}@${ref.slice(0, 7)}`
  return ref ? `${repo} ${readable(ref)}` : repo
}
