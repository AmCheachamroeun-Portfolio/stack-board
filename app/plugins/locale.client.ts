import { applyLocale, readStoredLocale } from '~/composables/useLocale'

/** Loaded before the first screen is drawn, so Khmer readers do not see English flash past. */
export default defineNuxtPlugin(async () => {
  const stored = readStoredLocale()
  if (stored && stored !== 'en') await applyLocale(stored).catch(() => {})
})
