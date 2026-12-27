import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import { Content, type Theme } from 'vitepress'
import './styles/tokens.css'
import './styles/buttons.css'
import './styles/landing.css'
import LandingPage from './landing/LandingPage.vue'

/**
 * Sandpost theme: pages bring their own header and footer, so the layout is their content alone.
 */
const theme: Theme = {
  Layout: Content,
  /**
   * Make the home page available to Markdown.
   */
  enhanceApp({ app }) {
    app.component('LandingPage', LandingPage)
  },
}

export default theme
