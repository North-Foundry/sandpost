import { ref } from 'vue'
import { useEventListener } from '@vueuse/core'
import { LOGIN_STARTS, type BackgroundChoices, type BackgroundState } from '@/api/desktop'

/**
 * The desktop app's choices about running in the background, for the settings. The state is null while
 * it loads, in browsers, and where the app cannot run without its window.
 */
export function useBackgroundSetting() {
  const bridge = window.sandpost?.background
  const state = ref<BackgroundState | null>(null)

  /**
   * Show the state the desktop app reports, keeping the last one if it cannot, and report which it was.
   */
  async function follow(answer: Promise<BackgroundState | null> | undefined): Promise<boolean> {
    try {
      state.value = await answer ?? null
      return true
    } catch (error) {
      console.error('Background setting not available:', error)
      return false
    }
  }
  const load = follow(bridge?.get()).then(() => state.value)
  // The user can change the login items in System Settings and come back.
  useEventListener(window, 'focus', () => follow(bridge?.get()))

  return {
    state,

    /**
     * The first state, once known.
     */
    load,

    /**
     * Choose whether the server goes on after the app quits.
     */
    setKeepRunning: (enabled: boolean) => follow(bridge?.setKeepRunning(enabled)),

    /**
     * Choose how Sandpost starts at login. Anything else changes nothing, such as the empty value of a
     * toggle group whose active button is pressed again.
     */
    async chooseLoginStart(value: unknown): Promise<void> {
      const choice = LOGIN_STARTS.find((known) => known === value)
      if (choice) await follow(bridge?.setLoginStart(choice))
    },

    /**
     * Save the answers of the first start, reporting whether that worked.
     */
    welcome: (choices: BackgroundChoices) => follow(bridge?.welcome(choices)),
  }
}
