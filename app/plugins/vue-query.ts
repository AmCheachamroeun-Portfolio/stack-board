import { MutationCache, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'
import { pendingWrites } from '~/features/tasks/board'

export default defineNuxtPlugin((nuxtApp) => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        gcTime: 10 * 60_000,
        refetchOnWindowFocus: true,
        retry: (count, error) => count < 2 && !(error as { code?: string }).code,
      },
    },
    // One place to report failed writes, so no mutation fails silently.
    mutationCache: new MutationCache({
      onError: (error, _vars, _context, mutation) => {
        if (!mutation.meta?.silent) toast.error(toMessage(error))
      },
    }),
  })
  nuxtApp.vueApp.use(VueQueryPlugin, { queryClient })

  // Cached data belongs to one account.
  const userId = useUserId()
  const leaving = useLeaving()
  watch(userId, (next, previous) => {
    if (!previous || next === previous) return
    queryClient.clear()
    pendingWrites.clear()
    // The session ended on its own (expired, revoked, or signed out in another tab). Without this the page
    // would keep its loading placeholders forever, because every query needs a user.
    if (!next && !leaving.value && !isPublicPath(window.location.pathname))
      window.location.assign(sessionEndedPath(window.location.pathname + window.location.search))
  })
})
