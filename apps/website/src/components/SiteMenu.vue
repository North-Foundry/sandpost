<script setup lang="ts">
/**
 * The links of the header on a phone, where the bar has room only for the logo: a button that opens them
 * over the page. In the documentation the theme's own menu holds them, over its pages.
 */
import { ref } from 'vue'
import { withBase } from 'vitepress'
import { Menu, X } from '@lucide/vue'
import { Button } from '@north-foundry/web-ui/button'
import {
  Sheet,
  SheetBody,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from '@north-foundry/web-ui/sheet'
import { links } from '../data/links'

defineOptions({ inheritAttrs: false })

defineProps<{
  /**
   * The `id` of the section being read.
   */
  section?: string
}>()

const open = ref(false)
</script>

<template>
  <Sheet v-model:open="open">
    <SheetTrigger as-child>
      <Button v-bind="$attrs" variant="ghost" size="icon" aria-label="Open the menu">
        <Menu aria-hidden="true" />
      </Button>
    </SheetTrigger>
    <SheetContent :show-close-button="false">
      <div class="flex items-center justify-between gap-4 ps-3">
        <SheetTitle>Sandpost</SheetTitle>
        <SheetDescription class="sr-only">The pages of this site.</SheetDescription>
        <SheetClose as-child>
          <Button variant="ghost" size="icon" aria-label="Close the menu">
            <X aria-hidden="true" />
          </Button>
        </SheetClose>
      </div>
      <SheetBody>
        <nav class="grid gap-1" aria-label="Main" @click="open = false">
          <Button as-child variant="ghost" size="lg" class="justify-start px-3">
            <a :href="withBase('/docs/')">Docs</a>
          </Button>
          <Button as-child variant="ghost" size="lg" class="justify-start px-3">
            <a class="vp-raw" href="#features" :aria-current="section === 'features' ? 'location' : undefined">Features</a>
          </Button>
          <Button as-child variant="ghost" size="lg" class="justify-start px-3">
            <a :href="links.repository">GitHub</a>
          </Button>
          <Button as-child variant="ghost" size="lg" class="justify-start px-3">
            <a :href="links.northFoundry">by North Foundry</a>
          </Button>
        </nav>
      </SheetBody>
    </SheetContent>
  </Sheet>
</template>
