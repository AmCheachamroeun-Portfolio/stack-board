import { useNow } from '@vueuse/core'
import { toDateKey } from '#shared/utils/dates'

/** Today's date on this device. Changes at midnight, so a page left open does not stay on yesterday. */
export function useToday() {
  const now = useNow({ interval: 60_000 })
  return computed(() => toDateKey(now.value))
}
