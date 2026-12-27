<script setup lang="ts">
import { useId } from 'vue'

defineProps<{ title: string, hint?: string }>()

const hintIdentifier = useId()
</script>

<template>
  <!--
    One setting: what it is on the left, its control on the right. The control receives the
    identifier of the hint, to be described by it.
  -->
  <div class="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3">
    <div class="flex min-w-0 flex-col gap-0.5">
      <h3 class="text-control font-medium">{{ title }}</h3>
      <p
        v-if="hint"
        :id="hintIdentifier"
        class="text-micro text-muted-foreground"
      >
        {{ hint }}
      </p>
    </div>
    <slot :hint-identifier="hintIdentifier" />
  </div>
</template>
