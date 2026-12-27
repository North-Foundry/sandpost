<script setup lang="ts">
/*
 * The app's own mark, which crumbles without end. Under reduced motion the page picks the still logo
 * itself, because browsers do not always pass the preference on to an SVG used as an image.
 */
import still from '../../../../assets/brand/sandpost-logo.svg?url'
import mark from '../../../frontend/src/assets/sandpost-mark.svg?url'
</script>

<template>
  <span class="flex items-center gap-2 font-redaction text-title leading-none font-bold">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" :srcset="still" />
      <!-- The lower quarter of the moving drawing is room for the falling grains. -->
      <img
        class="
          -mb-2.5 h-11 w-13 max-w-none
          motion-reduce:mr-1 motion-reduce:mb-0.5 motion-reduce:h-8 motion-reduce:w-12
        "
        :src="mark"
        width="52"
        height="44"
        alt=""
      />
    </picture>
    Sandpost
  </span>
</template>
