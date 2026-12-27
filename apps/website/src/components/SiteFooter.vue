<script setup lang="ts">
import { Button } from '@north-foundry/web-ui/button'
import { NorthArrow } from '@north-foundry/web-ui/north-arrow'
import { links } from '../data/links'
import SandpostLogo from './SandpostLogo.vue'
</script>

<template>
  <footer class="pt-6 pb-8" data-surface="gold">
    <div class="frame flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
      <SandpostLogo />
      <nav class="flex flex-wrap items-center gap-x-8 gap-y-2" aria-label="Footer">
        <Button as-child variant="link" class="h-auto p-0">
          <a :href="links.repository">GitHub</a>
        </Button>
        <Button as-child variant="link" class="h-auto p-0">
          <a :href="links.license">MIT License</a>
        </Button>
        <Button as-child variant="link" class="h-auto p-0">
          <a :href="links.northFoundry">Built by North Foundry <NorthArrow :size="44" :cell="1" ground="light" /></a>
        </Button>
      </nav>
    </div>
  </footer>
</template>
