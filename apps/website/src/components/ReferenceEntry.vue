<script setup lang="ts">
import { Separator } from '@north-foundry/web-ui/separator'

defineProps<{
  /**
   * What the entry holds or works with, at the other end of its title.
   */
  type: string
}>()
</script>

<template>
  <!-- One entry of a reference page. The title is a Markdown heading, so it keeps its link and its place in the page's index. -->
  <div class="mt-8">
    <Separator />
    <div class="flex flex-wrap items-baseline justify-between gap-x-4">
      <slot name="title" />
      <span class="text-control text-muted-foreground">{{ type }}</span>
    </div>
    <slot />
  </div>
</template>
