<script setup lang="ts">
import narrowPicture from '../assets/tour-narrow-1000.webp'
import narrowVideo from '../assets/tour-narrow.mp4?url'
import widePicture900 from '../assets/tour-wide-900.webp'
import widePicture1360 from '../assets/tour-wide-1360.webp'
import widePicture2040 from '../assets/tour-wide-2040.webp'
import widePicture2880 from '../assets/tour-wide-2880.webp'
import wideVideo from '../assets/tour-wide.mp4?url'
import { chapters } from '../../data/tour'

const widePictures = [
  `${widePicture900} 900w`,
  `${widePicture1360} 1360w`,
  `${widePicture2040} 2040w`,
  `${widePicture2880} 2880w`,
].join(', ')
</script>

<template>
  <div class="tour" data-tour :data-wide="wideVideo" :data-narrow="narrowVideo">
    <div class="window">
      <div class="screen">
        <img
          class="wide"
          :src="widePicture1360"
          :srcset="widePictures"
          sizes="(max-width: 1360px) 94vw, 1312px"
          width="2880"
          height="1800"
          alt="The Sandpost inbox: captured test emails, three personas in the sidebar and an order confirmation open beside the list."
          loading="eager"
        />
        <img
          class="narrow"
          :src="narrowPicture"
          width="1000"
          height="1800"
          alt="An order confirmation open in Sandpost on a phone."
          loading="lazy"
        />
        <video muted loop playsinline disablepictureinpicture preload="none" aria-hidden="true" tabindex="-1"></video>
      </div>
      <div class="chapters" role="group" aria-label="Product tour" hidden>
        <button v-for="{ label } in chapters" :key="label" type="button" data-chapter>{{ label }}</button>
        <button type="button" class="playback" data-playback aria-label="Play the tour">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path class="play" d="M4 2h2v1h2v1h2v1h2v1h2v4h-2v1h-2v1H8v1H6v1H4z"></path>
            <path class="pause" d="M3 2h4v12H3zM9 2h4v12H9z"></path>
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
  .window {
    border: 3px solid var(--night);
    background: var(--night);
  }

  .screen {
    position: relative;
  }

  .window :deep(img) {
    display: block;
    width: 100%;
    height: auto;
  }

  .window .narrow {
    display: none;
  }

  video {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    visibility: hidden;
  }

  .tour[data-ready] video {
    visibility: visible;
  }

  /* At the foot of the window, and in reach while that is still below the screen. */
  .chapters {
    display: flex;
    position: sticky;
    bottom: 0;
    padding-top: 3px;
    background: var(--night);
  }

  button {
    padding: 0.55rem 1.1rem 0.6rem;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--white);
    font: 600 1.125rem/1.5 var(--text);
    cursor: pointer;
  }

  button:hover {
    background: var(--navy);
  }

  button[aria-current='true'] {
    background: var(--gold);
    color: var(--night);
  }

  button:focus-visible {
    outline: 3px solid var(--sky);
    outline-offset: -3px;
  }

  .playback {
    display: grid;
    place-items: center;
    min-width: 2.75rem;
    margin-left: auto;
    padding-inline: 0.8rem;
  }

  svg {
    fill: currentColor;
  }

  .tour[data-playing] .play,
  .tour:not([data-playing]) .pause {
    display: none;
  }

  @media (max-width: 52rem) {
    .window :deep(.wide) {
      display: none;
    }

    .window .narrow {
      display: block;
    }

    .chapters {
      flex-wrap: wrap;
    }

    button {
      padding-inline: 0.35rem;
      font-size: 0.9rem;
    }

    .playback {
      min-width: 2.25rem;
      padding-inline: 0;
    }
  }
</style>
