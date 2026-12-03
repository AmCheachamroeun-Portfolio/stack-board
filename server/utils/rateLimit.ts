const hits = new Map<string, { count: number; reset: number }>()

/**
 * A per-instance brake on bursts. Serverless instances do not share memory, so durable limits
 * (such as the daily invitation cap) live in the database.
 */
export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()) {
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset <= now) hits.delete(k)
  const entry = hits.get(key)
  if (!entry || entry.reset <= now) {
    hits.set(key, { count: 1, reset: now + windowMs })
    return true
  }
  entry.count += 1
  return entry.count <= limit
}
