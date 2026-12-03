import type { Database } from '#shared/types/database.types'

export const useDb = () => useSupabaseClient<Database>()

/** The signed-in user's id, from verified session claims. */
export function useUserId() {
  const claims = useSupabaseUser()
  return computed(() => claims.value?.sub ?? null)
}
