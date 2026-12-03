import { MutationCache, QueryClient, VueQueryPlugin } from '@tanstack/vue-query'
import { toast } from 'vue-sonner'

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
  watch(userId, (next, previous) => {
    if (previous && next !== previous) queryClient.clear()
  })
})
