import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import { useDocumentStore } from './stores/document'
import { isNativeShell } from './platform'
import './style.css'

const pinia = createPinia()
createApp(App).use(pinia).mount('#app')

// Offline support for the web build only; native shells ship their files.
if (import.meta.env.PROD && !isNativeShell()) {
  void import('./pwa').then(({ setupPwa }) => setupPwa(() => useDocumentStore(pinia).dirty))
}
