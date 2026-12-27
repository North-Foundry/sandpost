<script setup lang="ts">
/**
 * The bar at the top, clear over the first picture. Once the page moves it is glass in the colours of
 * the section under it. Without scripts, which find that section, it stays at the top of the page.
 */
import { onMounted, ref } from 'vue'
import { withBase } from 'vitepress'
import { Button } from '@north-foundry/web-ui/button'
import { links } from '../data/links'
import { useHeader } from '../header/useHeader'
import SandpostLogo from './SandpostLogo.vue'

const header = ref<HTMLElement | null>(null)
const following = ref(false)
const { surface, scrolled } = useHeader(header)
onMounted(() => {
  following.value = true
})
</script>

<template>
  <header
    ref="header"
    class="inset-x-0 top-0 z-20 bg-transparent! text-foreground transition-colors"
    :class="[following ? 'fixed' : 'absolute', surface === 'gold' ? 'paper' : 'dark']"
  >
    <div
      class="
        absolute inset-0 border-b-2 border-current/25 backdrop-blur-md backdrop-saturate-150
        transition-[opacity,background-color]
      "
      :class="[surface === 'cobalt' ? 'bg-primary/80' : 'bg-background/80', scrolled ? 'opacity-100' : 'opacity-0']"
    />
    <div
      class="frame flex items-center justify-between gap-3 transition-[padding] desk:gap-6"
      :class="scrolled ? 'py-2.5' : 'py-5'"
    >
      <a :href="withBase('/')" aria-label="Sandpost home"><SandpostLogo /></a>
      <nav class="flex gap-4 desk:gap-8" aria-label="Main">
        <Button as-child variant="link" class="h-auto p-0">
          <a class="vp-raw" href="#features">Features</a>
        </Button>
        <Button as-child variant="link" class="h-auto p-0 max-sm:hidden">
          <a :href="links.repository">GitHub</a>
        </Button>
        <Button as-child variant="link" class="h-auto p-0 max-desk:hidden">
          <a :href="links.northFoundry">by North Foundry</a>
        </Button>
      </nav>
    </div>
  </header>
</template>
