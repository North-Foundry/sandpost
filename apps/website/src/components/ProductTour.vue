<script setup lang="ts">
import { ref } from 'vue'
import { Pause, Play } from '@lucide/vue'
import { Button } from '@north-foundry/web-ui/button'
import narrowPicture from '../assets/tour-narrow-1000.webp'
import narrowVideo from '../assets/tour-narrow.mp4?url'
import widePicture900 from '../assets/tour-wide-900.webp'
import widePicture1360 from '../assets/tour-wide-1360.webp'
import widePicture2040 from '../assets/tour-wide-2040.webp'
import widePicture2880 from '../assets/tour-wide-2880.webp'
import wideVideo from '../assets/tour-wide.mp4?url'
import { chapters } from '../data/tour'
import { useTour } from '../tour/useTour'

const widePictures = [
  `${widePicture900} 900w`,
  `${widePicture1360} 1360w`,
  `${widePicture2040} 2040w`,
  `${widePicture2880} 2880w`,
].join(', ')

const root = ref<HTMLElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)
const { available, ready, playing, current, choose, toggle } = useTour(root, video, {
  wide: wideVideo,
  narrow: narrowVideo,
})
</script>

<template>
  <div ref="root" class="dark border-3 border-background bg-background text-foreground">
    <div class="relative">
      <img
        class="block h-auto w-full max-desk:hidden"
        :src="widePicture1360"
        :srcset="widePictures"
        sizes="(max-width: 1360px) 94vw, 1312px"
        width="2880"
        height="1800"
        alt="The Sandpost inbox: captured test emails, three personas in the sidebar and an order confirmation open beside the list."
        loading="eager"
      />
      <img
        class="block h-auto w-full desk:hidden"
        :src="narrowPicture"
        width="1000"
        height="1800"
        alt="An order confirmation open in Sandpost on a phone."
        loading="lazy"
      />
      <video
        ref="video"
        class="absolute inset-0 size-full"
        :class="{ invisible: !ready }"
        muted
        loop
        playsinline
        disablepictureinpicture
        preload="none"
        aria-hidden="true"
        tabindex="-1"
      />
    </div>
    <!-- At the foot of the window, and in reach while that is still below the screen. -->
    <div
      v-show="available"
      class="sticky bottom-0 flex flex-wrap items-center bg-background pt-0.75"
      role="group"
      aria-label="Product tour"
    >
      <Button
        v-for="({ label }, index) in chapters"
        :key="label"
        variant="ghost"
        size="sm"
        class="rounded-none max-desk:px-1.5 max-desk:text-micro desk:px-4"
        :aria-current="index === current ? 'true' : undefined"
        @click="choose(index)"
      >
        {{ label }}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        class="ml-auto rounded-none max-desk:w-9"
        :aria-label="playing ? 'Pause the tour' : 'Play the tour'"
        @click="toggle"
      >
        <Pause v-if="playing" class="fill-current" />
        <Play v-else class="fill-current" />
      </Button>
    </div>
  </div>
</template>
