interface Result<T> {
  data: T
  error: unknown
}

/** Resolves a Supabase builder, throwing its error so TanStack Query can handle it. */
export async function unwrap<T>(request: PromiseLike<Result<T>>): Promise<NonNullable<T>> {
  const { data, error } = await request
  if (error) throw error
  return data as NonNullable<T>
}

export async function check(request: PromiseLike<{ error: unknown }>) {
  const { error } = await request
  if (error) throw error
}

/** For writes protected by RLS: an empty result means the policy rejected the row. */
export async function affected<T>(request: PromiseLike<Result<T[] | null>>) {
  const rows = await unwrap(request)
  if (!rows.length) throw Object.assign(new Error('denied'), { code: '42501' })
  return rows
}
