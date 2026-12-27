<script setup lang="ts">
/**
 * The features in one piece of furniture: three shelves of four compartments, in each an envelope that
 * acts the feature out. The names of the shelves are painted on its beams.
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
      furniture relative isolate -mx-2 mt-16 [--beam:clamp(6px,0.7vw,10px)] [--overhang:0.4rem]
      desk:mx-0 desk:[--overhang:0.75rem]
    "
  >
    <!-- The dust of the sky at the top of the page; without WebGL 2 the furniture is plain. -->
    <div
      class="
        group/scene pointer-events-none absolute inset-0 -z-10 overflow-hidden text-(--furniture-dust) [--dither-size:2]
        desk:[--dither-size:3]
      "
      data-scene="cabinet"
      aria-hidden="true"
    >
      <canvas class="absolute top-0 left-0 max-w-none [image-rendering:pixelated] group-data-fallback/scene:hidden" />
    </div>
    <div v-for="shelf in featureShelves" :key="shelf.title">
      <h3
        class="
          px-3 py-2 font-redaction text-heading font-bold tracking-tight text-(--furniture-name)
          shelf:px-[calc(var(--beam)+1rem)] shelf:text-title
        "
      >
        {{ shelf.title }}
      </h3>
      <ul
        class="
          grid grid-cols-1 gap-(--beam) px-(--beam) pb-(--beam)
          desk:grid-cols-4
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
              desk:aspect-[56/37] desk:object-cover desk:object-top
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
        absolute -right-(--overhang) bottom-full -left-(--overhang) h-5 border-b-4
        border-(--furniture-shade) bg-linear-to-b from-(--furniture-light) from-40% to-(--furniture) to-40%
      "
    />
    <div class="absolute top-full -right-(--overhang) -left-(--overhang) h-3 bg-(--furniture-shade)" />
  </div>
</template>
