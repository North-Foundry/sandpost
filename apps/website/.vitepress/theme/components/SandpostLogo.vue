<script setup lang="ts">
/*
 * The app's own mark, which crumbles without end. Under reduced motion the page picks the still logo
 * itself, because browsers do not always pass the preference on to an SVG used as an image.
 */
import still from '../../../../../assets/brand/sandpost-logo.svg?url'
import mark from '../../../../frontend/src/assets/sandpost-mark.svg?url'
</script>

<template>
  <span class="logo">
    <picture>
      <source media="(prefers-reduced-motion: reduce)" :srcset="still" />
      <img :src="mark" width="52" height="44" alt="" />
    </picture>
    Sandpost
  </span>
</template>

<style scoped>
  .logo {
    display: flex;
    align-items: center;
    gap: 0.45rem;
    font-family: var(--display);
    font-size: 1.75rem;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.01em;
  }

  /* The lower quarter of the drawing is room for the falling grains. */
  img {
    display: block;
    max-width: none;
    margin-bottom: -10px;
  }

  /* The still drawing is the envelope alone, at the same size and place. */
  @media (prefers-reduced-motion: reduce) {
    img {
      width: 48px;
      height: 32px;
      margin: 0 4px 2px 0;
    }
  }
</style>
