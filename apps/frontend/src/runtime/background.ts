import { ref } from 'vue'
import type { BackgroundState } from '@/api/desktop'

/**
 * The desktop app's choices about running in the background, for the settings. The state is null while
 * it loads, in browsers, and where the app cannot run without its window.
 */
export function useBackgroundSetting() {
  const bridge = window.sandpost?.background
  const state = ref<BackgroundState | null>(null)

  /**
   * Show the state the desktop app reports, keeping the last one if it cannot.
   */
  async function follow(answer: Promise<BackgroundState | null> | undefined): Promise<void> {
    try {
      state.value = await answer ?? null
    } catch (error) { console.error('Background setting not available:', error) }
  }
  void follow(bridge?.get())

  return {
    state,

    /**
     * Choose whether the server goes on after the app quits.
     */
    setKeepRunning: (enabled: boolean) => follow(bridge?.setKeepRunning(enabled)),
  }
}
