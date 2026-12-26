<template>
  <RouterView />
  <WelcomeDialog
    v-if="greeted"
    v-model:open="welcoming"
    :background="greeted"
    :save="welcome"
  />
</template>

<script setup lang="ts">
import { onMounted, ref, shallowRef } from 'vue'
import { RouterView } from 'vue-router'
import type { BackgroundState } from '@/api/desktop'
import { useTheme } from '@/composables/useTheme'
import WelcomeDialog from '@/features/welcome/WelcomeDialog.vue'
import { useBackgroundSetting } from '@/runtime/background'

const props = defineProps<{
  /**
   * Settles when nothing covers the window any more.
   */
  uncovered: Promise<void>
}>()

/*
 * Keep the appearance applied for as long as the app runs.
 */
useTheme()

/*
 * The desktop app asks once how it should run. Browsers have no such state, so they are never asked.
 */
const { load, welcome } = useBackgroundSetting()
const greeted = shallowRef<BackgroundState>()
const welcoming = ref(false)
onMounted(async () => {
  const [state] = await Promise.all([load, props.uncovered])
  if (!state || state.welcomed) return
  greeted.value = state
  welcoming.value = true
})
</script>
