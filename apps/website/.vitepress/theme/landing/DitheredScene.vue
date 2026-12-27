<script setup lang="ts">
import { computed } from 'vue'
import { withBase } from 'vitepress'
import type { SceneName } from './scenes/shaderSources'

const properties = defineProps<{
  /**
   * The scene to draw; its still picture has the same name.
   */
  scene: SceneName
}>()

const poster = computed(() => withBase(`/scenes/${properties.scene}.png`))
/**
 * Browsers without scripts get the picture. Vue would treat a `noscript` child as live markup.
 */
const withoutScript = computed(() => `<img class="without-script" src="${poster.value}" alt="">`)
</script>

<template>
  <div class="scene" :data-scene="scene" aria-hidden="true">
    <canvas></canvas>
    <img :src="poster" alt="" loading="lazy" />
    <component :is="'noscript'" v-html="withoutScript" />
  </div>
</template>

<style scoped>
  .scene {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
  }

  /* Anchored to the lower edge, where the sand meets the next section without a seam. */
  canvas {
    position: absolute;
    left: 0;
    bottom: 0;
    image-rendering: pixelated;
  }

  img,
  .scene :deep(.without-script) {
    display: none;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    object-position: 75% 100%;
    image-rendering: pixelated;
  }

  .scene[data-fallback] canvas {
    display: none;
  }

  .scene[data-fallback] > img,
  .scene :deep(.without-script) {
    display: block;
  }
</style>
