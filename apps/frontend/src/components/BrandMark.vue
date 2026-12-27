<script setup lang="ts">
import mark from '@/assets/sandpost-mark.svg'
import { cn } from '@/lib/utils'

/**
 * `compact` sizes the mark for the application header rather than authentication pages.
 */
defineProps<{ compact?: boolean }>()
</script>

<template>
  <span :class="cn('flex items-center font-semibold tracking-tight', compact ? 'gap-1' : 'gap-2')">
    <!--
      The envelope of the macOS icon, crumbling into sand, on a grid of 26 × 22 pixels. It is moved
      down to centre the envelope on the name, leaving the falling sand below.
    -->
    <img
      :src="mark"
      :class="cn('shrink-0', compact ? 'h-[33px] w-[39px] translate-y-[6px]' : 'h-[44px] w-[52px] translate-y-[8px]')"
      alt=""
      draggable="false"
    >
    <span :class="cn('font-redaction', compact ? 'text-control' : 'text-heading')">Sandpost</span>
  </span>
</template>
