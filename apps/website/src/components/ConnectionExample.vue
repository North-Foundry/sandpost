<script setup lang="ts">
/**
 * What an application may run on, as labels dropped on the sand: choosing one shows how to point it here.
 * The words that introduce them go in the slot, so they stand beside the example.
 */
import { computed, ref } from 'vue'
import { Button } from '@north-foundry/web-ui/button'
import { examples } from '../data/examples'

/** Where each label fell: how far down, in steps of the icon's pixel, and how much it turned. */
const falls = [
  [0, -2], [3, 1.5], [1, -1], [4, 2], [0, 1], [2, -2.5], [4, 1], [1, 2], [3, -1.5], [0, 1.5],
] as const

const current = ref(examples[0]!.id)
const example = computed(() => examples.find(({ id }) => id === current.value)!)
</script>

<template>
  <div>
    <slot />
    <h3 id="example-title" class="mt-10 text-heading font-semibold tracking-snug">What does your app run on?</h3>
    <ul class="mt-5 flex flex-wrap gap-x-4 gap-y-6 pb-4 shelf:max-w-120" aria-labelledby="example-title">
      <li
        v-for="({ id, label }, index) in examples"
        :key="id"
        :style="{ translate: `0 ${falls[index % falls.length]![0] * 0.25}rem`, rotate: `${falls[index % falls.length]![1]}deg` }"
      >
        <Button
          size="lg"
          :variant="id === current ? 'outline' : 'secondary'"
          :aria-pressed="id === current"
          aria-controls="example-code"
          @click="current = id"
        >
          {{ label }}
        </Button>
      </li>
    </ul>
  </div>
  <!-- As tall as the longest example, so choosing another does not move the page. -->
  <pre
    id="example-code"
    class="min-h-81 min-w-0 self-stretch overflow-x-auto bg-code px-6 py-5 text-caption text-code-foreground"
    tabindex="0"
    role="region"
    :aria-label="`${example.label} settings`"
  ><code>{{ example.code }}</code></pre>
</template>
