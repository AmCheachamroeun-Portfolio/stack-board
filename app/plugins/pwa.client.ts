import { toast } from 'vue-sonner'
import { t } from '#shared/utils/i18n'
import type { InstallPrompt } from '~/composables/useInstall'

/** How often a tab left open asks whether there is a newer service worker. */
const CHECK_EVERY = 60 * 60 * 1000

export default defineNuxtPlugin((nuxtApp) => {
  const offer = useInstallPrompt()
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    offer.value = event as InstallPrompt
  })
  window.addEventListener('appinstalled', () => (offer.value = null))

  const announce = (reload: () => void) =>
    toast(t('A new version of StackBoard is ready'), {
      id: 'app-update',
      duration: Number.POSITIVE_INFINITY,
      action: { label: t('Reload'), onClick: reload },
    })
  // Nuxt notices a new release by itself; reloading is left to the person.
  nuxtApp.hook('app:manifest:update', () => void announce(() => window.location.reload()))

  // In development the files are not hashed, so keeping any of them would only get in the way.
  if (import.meta.dev || !('serviceWorker' in navigator)) return

  nuxtApp.hook('app:mounted', async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js')
      let asked = false
      const offerUpdate = (worker: ServiceWorker) =>
        void announce(() => {
          asked = true
          worker.postMessage('SKIP_WAITING')
        })
      // Reload only when this tab asked for the change: the first installation also takes control.
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!asked) return
        asked = false
        window.location.reload()
      })
      if (registration.waiting && navigator.serviceWorker.controller) offerUpdate(registration.waiting)
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker)
        })
      })
      setInterval(() => void registration.update().catch(() => {}), CHECK_EVERY)
    } catch {
      // Without a service worker the app works as before.
    }
  })
})
