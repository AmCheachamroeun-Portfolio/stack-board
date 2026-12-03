import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'vue/compiler-sfc'
import { describe, expect, it } from 'vitest'

const app = fileURLToPath(new URL('../../app', import.meta.url))

// The parser's own node kinds, spelled out because they are only exported as const enums.
const ELEMENT = 1
const NATIVE = 0
const DIRECTIVE = 7
const COMMENT = 3
const TEXT = 2

interface Node {
  type: number
  tag?: string
  tagType?: number
  content?: unknown
  props?: { type: number; name: string }[]
  children?: Node[]
}

function walk(node: Node, visit: (node: Node) => void) {
  visit(node)
  for (const child of node.children ?? []) walk(child, visit)
}

/**
 * The drag library moves list items in the DOM by itself. That only works when each item is exactly one element that
 * Vue created for the `v-for`. A component as the item broke the board twice: its context menu, and later just a
 * comment above its root element (kept in development, stripped from production builds), made it several nodes.
 */
describe('draggable lists', () => {
  const files = readdirSync(app, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.vue'))
    .map((file) => join(app, file))
    .filter((file) => readFileSync(file, 'utf8').includes('<VueDraggable'))

  it('are found', () => {
    expect(files.length).toBeGreaterThan(0)
  })

  it.each(files)('use plain elements as their items in %s', (file) => {
    const ast = parse(readFileSync(file, 'utf8')).descriptor.template!.ast as unknown as Node
    const items: string[] = []
    walk(ast, (node) => {
      if (node.type !== ELEMENT || node.tag !== 'VueDraggable') return
      for (const child of node.children ?? []) {
        if (child.type === COMMENT || (child.type === TEXT && !String(child.content).trim())) continue
        const repeated = child.props?.some((p) => p.type === DIRECTIVE && p.name === 'for')
        items.push(
          child.type === ELEMENT && child.tagType === NATIVE && repeated ? 'element' : `not allowed: <${child.tag}>`,
        )
      }
    })
    expect(items.length).toBeGreaterThan(0)
    expect(items.filter((item) => item !== 'element')).toEqual([])
  })
})
