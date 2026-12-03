export const POSITION_GAP = 1024

interface Positioned {
  id: string
  position: number
}

export const byPosition = (a: Positioned, b: Positioned) => a.position - b.position || a.id.localeCompare(b.id)

/**
 * Optimistic mirror of the server's `move_task`: the rank that places an item before `beforeId`
 * (or at the end). The server's value replaces it once the mutation settles.
 */
export function positionBefore(siblings: Positioned[], movingId: string, beforeId: string | null): number {
  const sorted = siblings.filter((item) => item.id !== movingId).sort(byPosition)
  const index = beforeId ? sorted.findIndex((item) => item.id === beforeId) : -1
  if (index === -1) return (sorted.at(-1)?.position ?? 0) + POSITION_GAP
  const next = sorted[index]!.position
  const previous = sorted[index - 1]?.position
  return previous === undefined ? next - POSITION_GAP : (previous + next) / 2
}

/** The `before` target that moves an item one step up (-1) or down (+1); undefined when it cannot move. */
export function neighbourTarget(orderedIds: string[], id: string, step: -1 | 1): string | null | undefined {
  const index = orderedIds.indexOf(id)
  const target = index + step
  if (index === -1 || target < 0 || target >= orderedIds.length) return undefined
  return step === -1 ? orderedIds[target]! : (orderedIds[target + 1] ?? null)
}
