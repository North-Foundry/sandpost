<script setup lang="ts">
import { Button, type ButtonVariants } from '@north-foundry/web-ui/button'
import type { Download } from '../data/downloads'

defineProps<{
  title: string
  downloads: readonly Download[]
  variant: ButtonVariants['variant']
}>()
</script>

<template>
  <h3 class="mt-8 w-fit bg-background text-heading font-semibold tracking-snug">{{ title }}</h3>
  <ul class="mt-3 flex flex-wrap gap-3">
    <li v-for="{ system, processor, format, url } in downloads" :key="url">
      <Button as-child size="lg" :variant="variant" class="h-auto min-w-56 flex-col items-start gap-0 pt-3">
        <a :href="url">{{ system }}<span class="text-caption font-normal">{{ processor }}, .{{ format }}</span></a>
      </Button>
    </li>
  </ul>
</template>
