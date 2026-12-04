import { safeRedirect } from '#shared/utils/redirect'
import { useQuery } from '@tanstack/vue-query'
import { queryKeys } from '~/features/queryKeys'

export type OAuthProvider = 'google' | 'github'

/** Asks the Auth server which providers are enabled, so unconfigured buttons never appear. */
export function useAuthProviders() {
  const supabase = useRuntimeConfig().public.supabase
  return useQuery({
    queryKey: queryKeys.authProviders.of(),
    queryFn: async () => {
      const settings = await $fetch<{ external?: Partial<Record<OAuthProvider, boolean>> }>(
        `${supabase.url}/auth/v1/settings`,
        { headers: { apikey: supabase.key } },
      )
      return (['google', 'github'] as const).filter((name) => settings.external?.[name])
    },
    staleTime: Infinity,
    retry: false,
  })
}

export function useAfterSignIn() {
  const route = useRoute()
  const cookie = useSupabaseCookieRedirect()
  return () => {
    const saved = cookie.pluck()
    return navigateTo(safeRedirect(route.query.next ?? saved), { replace: true })
  }
}
