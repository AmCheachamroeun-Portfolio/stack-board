import { currentLocale, isLocale, setLocale, type Locale } from '#shared/utils/i18n'
import { toast } from 'vue-sonner'
import { usePrefs, useSavePrefs } from './usePrefs'

export const LOCALE_STORAGE = 'sb-locale'

export function readStoredLocale(): Locale | null {
  try {
    const value = localStorage.getItem(LOCALE_STORAGE)
    return isLocale(value) ? value : null
  } catch {
    return null
  }
}

export async function applyLocale(next: Locale) {
  await setLocale(next)
  if (currentLocale() !== next) return false
  try {
    localStorage.setItem(LOCALE_STORAGE, next)
  } catch {
    // Private windows can refuse storage; the choice then lasts for this visit.
  }
  return true
}

/** The language switch. The choice is kept on this device and, when signed in, on the account. */
export function useLocale() {
  const { prefs } = usePrefs()
  const save = useSavePrefs()
  const userId = useUserId()
  const locale = computed(currentLocale)
  async function change(next: Locale) {
    const account = userId.value
    const canSave = !!account && !!prefs.value && 'locale' in prefs.value
    try {
      // Ignore a dictionary load that was overtaken by a later choice.
      if ((await applyLocale(next)) && canSave && userId.value === account) save.mutate({ locale: next })
    } catch (error) {
      toast.error(toMessage(error))
    }
  }
  return { locale, change }
}

/** Brings the account's saved language to a device that has a different one. */
export function useAccountLocale() {
  const { prefs } = usePrefs()
  watch(
    () => prefs.value?.locale,
    (saved) => {
      if (isLocale(saved) && saved !== currentLocale()) void applyLocale(saved).catch(() => {})
    },
    { immediate: true },
  )
}
