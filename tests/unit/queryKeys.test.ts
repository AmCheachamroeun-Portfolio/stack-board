import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { queryKeys, writeKey } from '~/features/queryKeys'

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(dir, entry.name)) : [join(dir, entry.name)],
  )

describe('query keys', () => {
  it('starts every specific key with the prefix that refreshes its family', () => {
    expect(queryKeys.board.of('p1').slice(0, 1)).toEqual([...queryKeys.board.all])
    expect(queryKeys.task.of('t1')).toEqual(['task', 't1'])
    expect(queryKeys.home.mine('w1').slice(0, 1)).toEqual([...queryKeys.home.all])
  })

  it('gives every family its own prefix', () => {
    const roots = Object.values(queryKeys).map((family) => family.all[0])
    expect(new Set(roots).size).toBe(roots.length)
    expect(roots).not.toContain(writeKey('p1')[0])
  })

  it('is the only place that spells out a cache key', () => {
    const inline = /queryKey:\s*\[\s*['"]/
    const offenders = files('app')
      .filter((file) => /\.(ts|vue)$/.test(file) && !file.endsWith('queryKeys.ts'))
      .filter((file) => inline.test(readFileSync(file, 'utf8')))
    expect(offenders).toEqual([])
  })
})
