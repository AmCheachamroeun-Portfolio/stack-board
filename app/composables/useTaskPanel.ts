/** The open task lives in the URL, so it can be linked to and Back returns to the same board. */
export function useTaskPanel() {
  const route = useRoute()
  const router = useRouter()
  const taskId = computed(() => (typeof route.query.task === 'string' ? route.query.task : null))
  const open = (id: string) => router.push({ query: { ...route.query, task: id } })
  const close = () => {
    const { task: _task, ...query } = route.query
    return router.replace({ query })
  }
  const link = (id: string) => `${window.location.origin}/t/${id}`
  return { taskId, open, close, link }
}
