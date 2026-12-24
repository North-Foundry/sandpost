<script setup lang="ts">
import markDark from '@/assets/sandpost-mark-dark.svg'
import markLight from '@/assets/sandpost-mark-light.svg'
import { useTheme } from '@/composables/useTheme'
import { cn } from '@/lib/utils'

/**
 * `compact` sizes the mark for the application header rather than authentication pages.
 */
defineProps<{ compact?: boolean }>()

const { isDark } = useTheme()
</script>

<template>
  <span :class="cn('flex items-center font-semibold tracking-tight', compact ? 'gap-2' : 'gap-3')">
    <!--
      The animated mark of `assets/brand` without its empty rows. It is 32 × 27 pixels large, so
      only multiples of that size keep it sharp. It is moved down to centre the envelope on the
      name, leaving the falling sand below.
    -->
    <img :src="isDark ? markDark : markLight" :class="cn('shrink-0', compact ? 'h-[27px] w-8 translate-y-[3px]' : 'h-[54px] w-16 translate-y-[7px]')" alt="" />
    <span :class="compact ? 'text-sm' : 'text-lg'">Sandpost</span>
  </span>
</template>
