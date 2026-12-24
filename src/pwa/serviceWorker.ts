import { ref } from 'vue'
import { useUiStore } from '@/stores/ui'

/** True once every file of the app is stored on the device and it can start without a network. */
export const offlineReady = ref(false)

const UPDATE_CHECK_INTERVAL = 60 * 60 * 1000

/**
 * Registers the service worker and offers new versions instead of applying them. An update only
 * becomes active after the user agreed, and a tab with unsaved edits is never reloaded for it.
 */
export async function registerServiceWorker(): Promise<void> {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  const ui = useUiStore()
  const container = navigator.serviceWorker

  // The first installation also takes control of the page, which needs no reload.
  let controlled = container.controller !== null
  container.addEventListener('controllerchange', () => {
    if (!controlled) controlled = true
    else if (ui.hasUnsavedEdits) ui.reloadPending = true
    else window.location.reload()
  })

  try {
    const registration = await container.register('./sw.js', { scope: './', updateViaCache: 'none' })

    const watchWorker = (worker: ServiceWorker | null) => {
      if (!worker) return
      // The very first worker has nothing to replace. This has to be decided here: WebKit may hand
      // over control of the page before it reports that the worker is installed.
      const replacesAnother = registration.active !== null && registration.active !== worker
      const update = () => {
        if (worker.state === 'activated') offlineReady.value = true
        if (worker.state === 'installed' && replacesAnother && container.controller) {
          ui.applyUpdate = () => worker.postMessage({ type: 'SKIP_WAITING' })
        }
      }
      update()
      worker.addEventListener('statechange', update)
    }
    watchWorker(registration.active)
    watchWorker(registration.waiting)
    watchWorker(registration.installing)
    registration.addEventListener('updatefound', () => watchWorker(registration.installing))

    let lastCheck = Date.now()
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < UPDATE_CHECK_INTERVAL) return
      lastCheck = Date.now()
      // Fails without a network, which is the normal case for an offline app.
      registration.update().catch(() => {})
    })
  } catch {
    // The app also works without offline support; the settings page shows that it is not ready.
  }
}
