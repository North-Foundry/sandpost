<script setup lang="ts">
/**
 * The features in one piece of furniture: three shelves of four compartments, in each an envelope that
 * acts the feature out. The names of the shelves stand beside it, or on its beams where there is no room.
 */
import { onBeforeUnmount, onMounted } from 'vue'
import { Card, CardDescription, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { featureShelves } from '../data/features'
import { SCENE_HEIGHT, SCENE_WIDTH } from '../envelopes/envelopeScenes'
import { mountEnvelopes } from '../envelopes/mountEnvelopes'

const leaving = new AbortController()
onMounted(() => mountEnvelopes(leaving.signal))
onBeforeUnmount(() => leaving.abort())
</script>

<template>
  <div
    class="
      relative -mx-2 mt-16 [--beam:clamp(6px,0.7vw,10px)] [--label:0rem] [--overhang:0.4rem]
      desk:mx-0 desk:[--overhang:0.75rem]
      shelf:[--label:clamp(8.5rem,14vw,13rem)]
    "
  >
    <div
      v-for="shelf in featureShelves"
      :key="shelf.title"
      class="group/shelf shelf:grid shelf:grid-cols-[var(--label)_minmax(0,1fr)]"
    >
      <h3
        class="
          font-redaction font-bold tracking-tight
          max-shelf:bg-tone-signal-3 max-shelf:px-3 max-shelf:py-2 max-shelf:text-heading max-shelf:text-primary-foreground
          shelf:pt-(--beam) shelf:pr-4 shelf:text-title
        "
      >
        {{ shelf.title }}
      </h3>
      <ul
        class="
          grid grid-cols-1 gap-(--beam) bg-tone-signal-3 px-(--beam) pb-(--beam)
          desk:grid-cols-4
          shelf:group-first/shelf:pt-(--beam)
        "
      >
        <Card
          v-for="feature in shelf.features"
          :key="feature.scene"
          as="li"
          class="gap-0 py-0 max-desk:grid max-desk:grid-cols-[7rem_minmax(0,1fr)]"
        >
          <!--
            A taller compartment shows more of the dark above the picture. Beside the words, the front of the
            board under the envelope goes below the edge: it has the colour of the furniture, and the
            picture would seem to end before its card.
          -->
          <canvas
            class="
              block w-full bg-code [image-rendering:pixelated]
              max-desk:h-full max-desk:min-h-20 max-desk:object-contain max-desk:object-[left_50%_bottom_-0.375rem]
              desk:aspect-[56/40]
            "
            :data-envelope="feature.scene"
            :width="SCENE_WIDTH"
            :height="SCENE_HEIGHT"
            aria-hidden="true"
          />
          <CardHeader class="px-3 py-2.5 max-desk:content-center max-desk:gap-y-0 desk:pt-3.5 desk:pb-5 shelf:px-4">
            <CardTitle as="h4" class="max-shelf:text-control">{{ feature.title }}</CardTitle>
            <CardDescription as="p" class="text-card-foreground max-desk:text-caption">
              {{ feature.description }}
            </CardDescription>
          </CardHeader>
        </Card>
      </ul>
    </div>
    <!-- The top board, then the foot. -->
    <div
      class="
        absolute -right-(--overhang) bottom-full left-[calc(var(--label)-var(--overhang))] h-5 border-b-3
        border-foreground bg-linear-to-b from-tone-signal-2 from-45% to-tone-signal-3 to-45%
      "
    />
    <div class="absolute top-full -right-(--overhang) left-[calc(var(--label)-var(--overhang))] h-3 bg-tone-signal-5" />
  </div>
</template>
