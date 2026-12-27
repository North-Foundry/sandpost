<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useData } from 'vitepress'
import { Button } from '@north-foundry/web-ui/button'
import { Separator } from '@north-foundry/web-ui/separator'
import { data as downloads } from '../data/release.data'
import { links } from '../data/links'
import { useOverscroll } from '../overscroll/useOverscroll'
import { mountScenes } from '../scenes/mountScenes'
import ConnectionExample from './ConnectionExample.vue'
import DitheredScene from './DitheredScene.vue'
import DownloadList from './DownloadList.vue'
import FeatureCabinet from './FeatureCabinet.vue'
import ProductTour from './ProductTour.vue'
import SiteFooter from './SiteFooter.vue'
import SiteHeader from './SiteHeader.vue'

/*
 * Links to a section of this page carry `vp-raw`: the browser follows them itself, with the smooth
 * scrolling and the reduced motion rule of the stylesheet.
 */
const { description } = useData()
const leaving = new AbortController()

/** The large titles in Redaction, set tight. */
const titleClasses = 'font-redaction text-display font-bold tracking-tight'
/** The words under a title. */
const leadClasses = 'mt-7 max-w-[24em] text-control desk:text-heading'

useOverscroll()
onMounted(() => mountScenes(leaving.signal))
onBeforeUnmount(() => leaving.abort())
</script>

<template>
  <div class="text-control">
    <div class="fixed top-2 left-2 z-30 not-focus-within:sr-only">
      <Button as-child size="sm">
        <a class="vp-raw" href="#main">Skip to content</a>
      </Button>
    </div>

    <SiteHeader />

    <main id="main" class="outline-none" tabindex="-1">
      <div
        class="
          dark relative flex min-h-216 flex-col bg-primary! text-foreground
          [--focus-x:0.24] [--focus-y:0.37] [--zoom:1.55]
          desk:min-h-[max(50rem,100svh)] desk:[--focus-x:0.56] desk:[--focus-y:0.555] desk:[--zoom:1.05]
        "
        data-surface="cobalt"
      >
        <DitheredScene scene="conveyor" />
        <div class="frame pt-[calc(5.25rem+clamp(1.5rem,5vh,4rem))]">
          <h1 :class="titleClasses">Send emails. <span class="block text-signal">Deliver none.</span></h1>
          <p :class="leadClasses">{{ description }}</p>
          <div class="mt-8 flex flex-wrap items-center gap-4">
            <Button as-child variant="secondary" size="lg">
              <a class="vp-raw" href="#download">Download</a>
            </Button>
            <Button as-child variant="outline" size="lg">
              <a :href="links.repository">View on GitHub</a>
            </Button>
          </div>
        </div>
      </div>

      <section
        class="frame -mt-16 pb-[clamp(4rem,8vw,7rem)] desk:-mt-30"
        data-surface="gold"
        aria-label="Sandpost at work"
      >
        <ProductTour />
      </section>

      <div class="frame"><Separator class="mb-10" /></div>

      <section
        class="
          frame grid items-start gap-x-[clamp(2rem,5vw,5rem)] gap-y-8
          pt-[clamp(2.5rem,5vw,4.5rem)] pb-[clamp(4rem,8vw,7rem)]
          shelf:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]
        "
        aria-labelledby="connect-title"
      >
        <h2 id="connect-title" class="shelf:col-span-2" :class="titleClasses">They all land here.</h2>
        <ConnectionExample>
          <p class="max-w-[24em] text-control desk:text-heading">
            Use Sandpost instead of a real mail server. Every email your application sends shows up in
            an inbox your whole team can open.
          </p>
        </ConnectionExample>
      </section>

      <div class="frame"><Separator class="mb-10" /></div>

      <section
        id="features"
        class="frame pt-[clamp(2.5rem,5vw,4.5rem)] pb-[clamp(6rem,13vw,12rem)]"
        aria-labelledby="features-title"
      >
        <h2 id="features-title" :class="titleClasses">Features</h2>
        <FeatureCabinet />
      </section>

      <section
        id="download"
        class="
          dark relative min-h-[max(52rem,100svh)] bg-background text-foreground
          [--focus-x:0.42] [--focus-y:0.16] [--zoom:1.75]
          desk:[--focus-x:0.62] desk:[--focus-y:0.3] desk:[--zoom:1.05]
        "
        data-surface="night"
        aria-labelledby="release-title"
      >
        <DitheredScene scene="receiver" />
        <!-- The ground behind the words keeps the stars from showing between the letters. -->
        <div class="frame pt-[clamp(5rem,9vw,8rem)] pb-120 desk:pb-80">
          <h2 id="release-title" :class="titleClasses">Get Sandpost.</h2>
          <p :class="leadClasses" class="w-fit bg-background">
            Free{{ downloads.stage ? `, open source and in ${downloads.stage}` : ' and open source' }}. This is
            <span class="whitespace-nowrap">version {{ downloads.version }}</span>.
          </p>
          <div class="max-w-160">
            <DownloadList title="Desktop app" :downloads="downloads.desktop" variant="secondary" />
            <DownloadList title="Command line" :downloads="downloads.commandLine" variant="default" />
            <h3 class="mt-8 w-fit bg-background text-control font-semibold">Container</h3>
            <pre
              class="mt-3 bg-code px-4 py-3.5 text-caption wrap-anywhere whitespace-pre-wrap text-code-foreground"
              tabindex="0"
              role="region"
              aria-label="Container command"
            ><code>{{ downloads.containerCommand }}</code></pre>
          </div>
          <Button as-child variant="link" class="mt-8 h-auto bg-background p-0 underline">
            <a :href="links.releases">All releases and checksums</a>
          </Button>
        </div>
      </section>
    </main>

    <SiteFooter />
  </div>
</template>
