import { createApp } from 'vue'
import App from './App.vue'
import { createSandpostClient, sandpostClientKey } from '@/runtime/client'
import { createAppRouter } from '@/router'
import { connectMenu } from '@/runtime/menuCommands'
import { reportErrors } from '@/runtime/errorReports'
import { limitTextSelection } from '@/runtime/textSelection'
import { insetTitleBar } from '@/runtime/windowChrome'
import { useTheme } from '@/composables/useTheme'
import { useZoom } from '@/composables/useZoom'
import { liftCover } from '@/features/splash/cover'
import { playSplash, shouldPlaySplash } from '@/features/splash/playSplash'
import { i18n, syncLocale } from '@/i18n'
import './style.css'

/*
 * Let the shell reserve room for, and drag the window around, macOS traffic lights.
 */
if (insetTitleBar) document.documentElement.dataset.titleBar = 'inset'

/*
 * The desktop app limits text selection to what is worth copying; see `style.css`.
 */
if (window.sandpost) limitTextSelection()

const client = createSandpostClient()
syncLocale()
connectMenu(window.sandpost?.menu)
let uncover = (): void => {}
const uncovered = new Promise<void>((resolve) => { uncover = resolve })
const app = createApp(App, { uncovered })
  .use(i18n)
  .provide(sandpostClientKey, client)
  .use(createAppRouter(client))
if (window.sandpost?.logs) reportErrors(app, window.sandpost.logs.report)

/*
 * The desktop app has the size of its interface among its settings.
 */
const sized = window.sandpost ? app.runWithContext(() => useZoom().ready()) : Promise.resolve()

/*
 * The desktop app opens on its mark, drawn in dust; it covers the window, at its final size, while the
 * app loads behind it.
 */
if (shouldPlaySplash()) void sized.then(playSplash).finally(uncover)
else uncover()

/*
 * Themes are separate stylesheets: wait for the saved one instead of flashing the default. By then the
 * animation, if it plays, is already over the page.
 */
void Promise.all([sized, app.runWithContext(() => useTheme().ready())]).finally(() => {
  app.mount('#app')
  liftCover()
})
