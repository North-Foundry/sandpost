import { Content, type Theme } from 'vitepress'
import '../../src/styles/site.css'
import LandingPage from '../../src/components/LandingPage.vue'

/**
 * The entry point VitePress looks for. Pages bring their own header and footer, so the layout is their
 * content alone.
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
