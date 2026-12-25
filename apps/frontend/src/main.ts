import { createApp } from 'vue'
import App from './App.vue'
import { createSandpostClient, sandpostClientKey } from '@/runtime/client'
import { createAppRouter } from '@/router'
import { insetTitleBar } from '@/runtime/windowChrome'
import { useTheme } from '@/composables/useTheme'
import { playSplash, shouldPlaySplash } from '@/features/splash/playSplash'
import { i18n, syncLocale } from '@/i18n'
import './style.css'

/*
 * Let the shell reserve room for, and drag the window around, macOS traffic lights.
 */
if (insetTitleBar) document.documentElement.dataset.titleBar = 'inset'

const client = createSandpostClient()
syncLocale()
const app = createApp(App)
  .use(i18n)
  .provide(sandpostClientKey, client)
  .use(createAppRouter(client))

/*
 * The desktop app opens on its mark, drawn in dust; it covers the window while the app loads behind it.
 */
if (window.sandpost && shouldPlaySplash()) void playSplash()

/*
 * Themes are separate stylesheets: wait for the saved one instead of flashing the default.
 */
void app.runWithContext(() => useTheme().ready()).finally(() => app.mount('#app'))
