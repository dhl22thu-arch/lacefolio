import { createPinia } from 'pinia'
import { createApp } from 'vue'
import App from './App.vue'
import { trackViewport } from './composables/viewport'
import { registerServiceWorker } from './pwa/serviceWorker'
import { router } from './router'
import { useBackupStore } from './stores/backup'
import { useLedgerStore } from './stores/ledger'
import { useSettingsStore } from './stores/settings'
import './styles/tokens.css'
import './styles/base.css'

const app = createApp(App).use(createPinia()).use(router)
useSettingsStore().start()
useLedgerStore().start()
useBackupStore().start()
trackViewport()
app.mount('#app')
void registerServiceWorker()
