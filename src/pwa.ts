import { registerSW } from 'virtual:pwa-register'
import { notify } from './notify'

/**
 * Registers the service worker that makes the web app work offline. Not used
 * inside the native (Tauri) shells, which bundle their files anyway.
 */
export function setupPwa(hasUnsavedWork: () => boolean) {
  if (!('serviceWorker' in navigator)) return
  const update = registerSW({
    immediate: true,
    onNeedRefresh() {
      notify(
        'info',
        hasUnsavedWork()
          ? 'An update to PDF Sign is ready. Save your work, then reload to use it.'
          : 'An update to PDF Sign is ready.',
        0,
        { label: 'Reload', run: () => void update(true) },
      )
    },
    onOfflineReady() {
      notify('success', 'PDF Sign is ready to work offline.')
    },
    onRegisterError() {
      notify('error', "Offline mode couldn't be set up in this browser. The app still works while online.")
    },
  })
}
