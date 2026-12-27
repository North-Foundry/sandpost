<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import { useData, withBase } from 'vitepress'
import SandpostLogo from '../components/SandpostLogo.vue'
import SiteFooter from '../components/SiteFooter.vue'
import { commandLineDownloads, containerCommand, desktopDownloads, version } from '../../data/downloads'
import { featureShelves } from '../../data/features'
import { links } from '../../data/links'
import ConnectionExample from './ConnectionExample.vue'
import DitheredScene from './DitheredScene.vue'
import ProductTour from './ProductTour.vue'
import SandDivider from './SandDivider.vue'
import { SCENE_HEIGHT, SCENE_WIDTH } from './envelopes/envelopeScenes'
import { mountEnvelopes } from './envelopes/mountEnvelopes'
import { mountHeader } from './header'
import { mountScenes } from './scenes/mountScenes'
import { mountTour } from './tour'

/*
 * Links to a section of this page carry `vp-raw`: the browser follows them itself, with the smooth
 * scrolling and the reduced motion rule of the stylesheet.
 */
const { description } = useData()
const leaving = new AbortController()

onMounted(() => {
  mountScenes(leaving.signal)
  mountEnvelopes(leaving.signal)
  mountHeader(leaving.signal)
  mountTour(leaving.signal)
})
onBeforeUnmount(() => leaving.abort())
</script>

<template>
  <div class="landing">
    <a class="skip-link vp-raw" href="#main">Skip to content</a>

    <header class="site-header" data-header>
      <div class="frame">
        <a :href="withBase('/')" aria-label="Sandpost home"><SandpostLogo /></a>
        <nav aria-label="Main">
          <a class="vp-raw" href="#features">Features</a>
          <a class="source" :href="links.repository">GitHub</a>
          <a class="by" :href="links.northFoundry">by North Foundry</a>
        </nav>
      </div>
    </header>

    <main id="main" tabindex="-1">
      <div class="hero" data-surface="cobalt">
        <DitheredScene scene="conveyor" />
        <div class="frame hero-copy">
          <h1>Send emails. <span>Deliver none.</span></h1>
          <p>{{ description }}</p>
          <div class="actions">
            <a class="button vp-raw" href="#download">Download</a>
            <a class="button quiet" :href="links.repository">View on GitHub</a>
          </div>
        </div>
      </div>

      <section class="inbox frame" data-surface="gold" aria-label="Sandpost at work">
        <ProductTour />
      </section>

      <SandDivider />

      <section class="connect frame" aria-labelledby="connect-title">
        <div>
          <h2 id="connect-title">They all land here.</h2>
          <p>
            Use Sandpost instead of a real mail server. Every email your application sends shows up in
            an inbox your whole team can open.
          </p>
        </div>
        <ConnectionExample />
      </section>

      <SandDivider />

      <section id="features" class="features" aria-labelledby="features-title">
        <div class="frame">
          <h2 id="features-title">Features</h2>
          <div class="cabinet">
            <div v-for="shelf in featureShelves" :key="shelf.title" class="shelf">
              <h3>{{ shelf.title }}</h3>
              <ul>
                <li v-for="feature in shelf.features" :key="feature.scene">
                  <canvas :data-envelope="feature.scene" :width="SCENE_WIDTH" :height="SCENE_HEIGHT" aria-hidden="true"></canvas>
                  <div>
                    <h4>{{ feature.title }}</h4>
                    <p>{{ feature.description }}</p>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      <section id="download" class="release" data-surface="night" aria-labelledby="release-title">
        <DitheredScene scene="receiver" />
        <div class="frame release-copy">
          <h2 id="release-title">Get Sandpost.</h2>
          <p class="lead">Free, open source and in alpha. This is <span class="version">version {{ version }}</span>.</p>
          <div class="downloads">
            <h3>Desktop app</h3>
            <ul>
              <li v-for="{ system, processor, format, url } in desktopDownloads" :key="url">
                <a class="button" :href="url">{{ system }}<span>{{ processor }}, .{{ format }}</span></a>
              </li>
            </ul>
            <h3>Command line</h3>
            <ul>
              <li v-for="{ system, processor, format, url } in commandLineDownloads" :key="url">
                <a class="button plain" :href="url">{{ system }}<span>{{ processor }}, .{{ format }}</span></a>
              </li>
            </ul>
            <h3>Container</h3>
            <pre tabindex="0" role="region" aria-label="Container command"><code>{{ containerCommand }}</code></pre>
          </div>
          <a class="all-releases" :href="links.releases">All releases and checksums</a>
        </div>
      </section>
    </main>

    <SiteFooter />
  </div>
</template>
