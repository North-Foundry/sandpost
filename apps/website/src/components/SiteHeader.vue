<script setup lang="ts">
/**
 * The bar at the top of the whole site, tall at the top of a page and narrower once the page moves. Over
 * the home page it floats, clear at first and then glass in the colours of the section under it. The
 * documentation starts below it, so there it is always glass in the colour of the page, light or dark,
 * with a line that parts it from the menu. Without scripts it stays at the top of the home page.
 *
 * On a phone the links are in a menu: `SiteMenu` on the home page, the theme's own in the documentation.
 *
 * Logo and links always wear the home page's accent, so they are the same size on every page.
 */
import { computed, onMounted, ref } from 'vue'
import { useData, withBase } from 'vitepress'
import { Button } from '@north-foundry/web-ui/button'
import { links } from '../data/links'
import { useHeader } from '../header/useHeader'
import SandpostLogo from './SandpostLogo.vue'
import SiteMenu from './SiteMenu.vue'

const properties = defineProps<{
  /**
   * Whether the bar floats over the sections of the home page.
   */
  floating?: boolean
}>()

const { page, isDark } = useData()
const header = ref<HTMLElement | null>(null)
const logo = ref<HTMLElement | null>(null)
const navigation = ref<HTMLElement | null>(null)
const following = ref(false)
const { surface, section, scrolled } = useHeader(header, logo, navigation, properties.floating)
// The HTML is the same for every reader, so the scheme of the system counts only once it is on screen.
const scheme = computed(() => {
  const darkGround = properties.floating ? surface.value !== 'gold' : following.value && isDark.value
  return darkGround ? 'dark' : 'light'
})
onMounted(() => {
  following.value = true
})
</script>

<template>
  <header
    ref="header"
    class="z-20"
    :class="floating
      ? ['inset-x-0 top-0 bg-transparent! text-foreground transition-colors', following ? 'fixed' : 'absolute', scheme]
      : 'pointer-events-none relative h-(--header-tall) md:sticky md:top-0'"
    :data-scrolled="scrolled ? '' : undefined"
  >
    <div
      class="absolute inset-x-0 top-0 h-(--header-height) backdrop-blur-md backdrop-saturate-150"
      :class="floating
        ? [
          'header-pace border-b-2 border-current/25 transition-[opacity,background-color]',
          surface === 'cobalt' ? 'bg-primary/80' : 'bg-background/80',
          scrolled ? 'opacity-100' : 'opacity-0',
        ]
        : 'border-b bg-background/88'"
    />
    <div class="relative bg-transparent!" :class="[scheme, floating ? 'text-foreground' : 'text-(--page-foreground)']" data-theme="sandpost" data-accent="bold">
      <div
        class="pointer-events-auto flex h-(--header-height) items-center justify-between gap-3 desk:gap-6"
        :class="floating ? 'frame' : 'frame-docs'"
      >
        <a ref="logo" class="header-pace transition-transform" :href="withBase('/')" aria-label="Sandpost home">
          <SandpostLogo />
        </a>
        <!-- The last link ends where the page does: the room around its words reaches past it. -->
        <nav ref="navigation" class="header-pace -me-3 flex transition-transform desk:gap-2" aria-label="Main">
          <Button as-child variant="ghost" size="sm" class="px-3 max-md:hidden">
            <a
              :href="withBase('/docs/')"
              :aria-current="page.relativePath.startsWith('docs/') ? 'true' : undefined"
            >Docs</a>
          </Button>
          <Button as-child variant="ghost" size="sm" class="px-3 max-md:hidden">
            <!-- On the home page the browser follows it itself, with the smooth scrolling of the stylesheet. -->
            <a
              v-if="floating"
              class="vp-raw"
              href="#features"
              :aria-current="section === 'features' ? 'location' : undefined"
            >Features</a>
            <a v-else :href="withBase('/#features')">Features</a>
          </Button>
          <Button as-child variant="ghost" size="sm" class="px-3 max-md:hidden">
            <a :href="links.repository">GitHub</a>
          </Button>
          <Button as-child variant="ghost" size="sm" class="px-3 max-desk:hidden">
            <a :href="links.northFoundry">by North Foundry</a>
          </Button>
          <SiteMenu v-if="floating" class="md:hidden" :section="section" />
        </nav>
      </div>
    </div>
  </header>
</template>
