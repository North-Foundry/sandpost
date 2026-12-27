<script setup lang="ts">
/**
 * A command to run in a terminal, with a button at its right that copies it.
 */
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Check, Copy } from '@lucide/vue'
import { Button } from '@north-foundry/web-ui/button'

const props = defineProps<{
  /** What the command is, for screen readers: "Container command". */
  label: string
  command: string
}>()

/** How long the button confirms a copy. */
const CONFIRMATION_MS = 2000

/** Without scripts the button would do nothing, so it shows only once the page runs. */
const ready = ref(false)
const copied = ref(false)
const message = ref('')
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  ready.value = true
})
onBeforeUnmount(() => clearTimeout(timer))

/**
 * Copy the command and say how it went; the command stays selectable if the browser refuses.
 */
async function copy() {
  clearTimeout(timer)
  try {
    await navigator.clipboard.writeText(props.command)
    copied.value = true
    message.value = 'Copied'
  } catch {
    copied.value = false
    message.value = 'Could not copy. Select the command instead.'
  }
  timer = setTimeout(() => {
    copied.value = false
    message.value = ''
  }, CONFIRMATION_MS)
}
</script>

<template>
  <div class="mt-3 flex items-center gap-2 bg-code pr-2 text-code-foreground">
    <pre
      class="min-w-0 flex-1 px-4 py-3.5 text-caption wrap-anywhere whitespace-pre-wrap"
      tabindex="0"
      role="region"
      :aria-label="label"
    ><code>{{ command }}</code></pre>
    <Button
      variant="ghost"
      size="icon"
      class="shrink-0"
      :class="{ invisible: !ready }"
      :aria-label="`Copy ${label.toLowerCase()}`"
      title="Copy"
      @click="copy"
    >
      <Check v-if="copied" aria-hidden="true" />
      <Copy v-else aria-hidden="true" />
    </Button>
    <span class="sr-only" role="status">{{ message }}</span>
  </div>
</template>
