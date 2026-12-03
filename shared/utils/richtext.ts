export interface DocNode {
  type?: string
  text?: string
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
  content?: DocNode[]
}

export const isSafeUrl = (url: string) => /^(https?:\/\/|mailto:|\/[^/]|#)/i.test(url)

export function docToText(node: DocNode | null | undefined): string {
  if (!node) return ''
  if (node.type === 'text') return node.text ?? ''
  if (node.type === 'mention') return `@${String(node.attrs?.label ?? '')}`
  const inner = (node.content ?? []).map(docToText).join('')
  return ['paragraph', 'heading', 'codeBlock', 'listItem', 'taskItem'].includes(node.type ?? '') ? `${inner}\n` : inner
}

export const textToDoc = (text: string): DocNode => ({
  type: 'doc',
  content: text.split('\n').map((line) => ({ type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [] })),
})
