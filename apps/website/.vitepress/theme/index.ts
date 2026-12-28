import { createTheme } from '@north-foundry/vitepress-theme'
import { Content, inBrowser, type Theme, useData } from 'vitepress'
import { computed, defineComponent, h, watch } from 'vue'
import '../../src/styles/site.css'
import LandingPage from '../../src/components/LandingPage.vue'
import MermaidDiagram from '../../src/components/MermaidDiagram.vue'
import ReferenceEntry from '../../src/components/ReferenceEntry.vue'
import SiteFooter from '../../src/components/SiteFooter.vue'
import SiteHeader from '../../src/components/SiteHeader.vue'

const documentation = createTheme({ brand: false, components: { LandingPage, MermaidDiagram, ReferenceEntry } })

/**
 * The entry point VitePress looks for: North Foundry's documentation theme with the site's header and
 * footer around it, and the home page, which asks for no layout and brings its own header and footer.
 */
const theme: Theme = {
  ...documentation,
  Layout: defineComponent({
    name: 'SiteLayout',
    /**
     * Keep the accent of the theme in step with the page: `bold` is only for the home page.
     */
    setup() {
      const { frontmatter } = useData()
      const isHome = computed(() => frontmatter.value.layout === false)
      watch(isHome, (home) => {
        if (inBrowser) document.documentElement.dataset.accent = home ? 'bold' : 'default'
      }, { immediate: true })

      return () => isHome.value
        ? h(Content)
        : h(documentation.Layout!, null, {
            'layout-top': () => h(SiteHeader),
            'layout-bottom': () => h(SiteFooter),
          })
    },
  }),
}

export default theme
