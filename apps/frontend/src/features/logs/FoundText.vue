<script setup lang="ts">
import { h, type VNode } from 'vue'
import { splitMatches } from './highlight'

const props = defineProps<{
  text: string,
  search: string
}>()

/**
 * Draw the text with its matches marked. A template would add spaces, which show inside a `pre`.
 */
const Parts = (): (string | VNode)[] => splitMatches(props.text, props.search).map((part) =>
  part.found ? h('mark', { class: 'rounded-sm bg-primary text-primary-foreground' }, part.text) : part.text
)
</script>

<template>
  <Parts />
</template>
