import { createSharedComposable, useIntervalFn } from '@vueuse/core'
import { toDateKey } from '#shared/utils/dates'

/** Today's date on this device. Changes at midnight, so a page left open does not stay on yesterday. */
export const useToday = createSharedComposable(() => {
  const today = ref(toDateKey(new Date()))
  useIntervalFn(() => {
    today.value = toDateKey(new Date())
  }, 60_000)
  return readonly(today)
})
