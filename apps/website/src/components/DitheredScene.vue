<script setup lang="ts">
import { withBase } from 'vitepress'
import type { SceneName } from '../scenes/shaderSources'

defineProps<{
  /**
   * The scene to draw; its still picture has the same name.
   */
  scene: SceneName
}>()
</script>

<template>
  <div
    class="group/scene pointer-events-none absolute inset-0 overflow-hidden [--dither-size:2] desk:[--dither-size:3]"
    :data-scene="scene"
    aria-hidden="true"
  >
    <!-- Anchored to the lower edge, where the sand meets the next section without a seam. -->
    <canvas class="absolute bottom-0 left-0 max-w-none [image-rendering:pixelated] group-data-fallback/scene:hidden" />
    <!-- In its place where it cannot be drawn: without scripts or without WebGL 2. -->
    <img
      class="
        absolute inset-0 hidden size-full object-cover object-[75%_100%] [image-rendering:pixelated]
        group-data-fallback/scene:block noscript:block
      "
      :src="withBase(`/scenes/${scene}.png`)"
      alt=""
      loading="lazy"
    />
  </div>
</template>
