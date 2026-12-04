/** The browser's offer to install the app, where it makes one. Caught by the PWA plugin. */
export interface InstallPrompt extends Event {
  prompt: () => Promise<unknown>
}

export const useInstallPrompt = () => useState<InstallPrompt | null>('install-prompt', () => null)

export function useInstall() {
  const offer = useInstallPrompt()
  return {
    canInstall: computed(() => !!offer.value),
    async install() {
      const prompt = offer.value
      // An offer can be used once.
      offer.value = null
      await prompt?.prompt()
    },
  }
}
