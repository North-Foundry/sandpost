<script setup lang="ts">
/**
 * Fades one element into the next where only its content changes, such as a status line. The child is a
 * single element with a changing `key`. The library's rule makes the change immediate with reduced motion.
 */
</script>

<template>
  <Transition
    mode="out-in"
    enter-active-class="transition-opacity duration-200 ease-out"
    enter-from-class="opacity-0"
    leave-active-class="transition-opacity duration-100 ease-in"
    leave-to-class="opacity-0"
  >
    <slot />
  </Transition>
</template>
