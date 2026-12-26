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
  const failed = ref(false)

  /**
   * Show the state the desktop app reports, keeping the last one if it cannot, and report which it was.
   */
  async function follow(answer: Promise<BackgroundState | null> | undefined): Promise<boolean> {
    try {
      state.value = await answer ?? null
      return true
    }
    catch (error) {
      console.error('Background setting not available:', error)
      return false
    }
  }

  /**
   * Save a choice, telling the settings when it could not be saved.
   */
  async function save(answer: Promise<BackgroundState | null> | undefined): Promise<void> {
    failed.value = !await follow(answer)
  }

  const load = follow(bridge?.get()).then(() => state.value)
  // The login item is a file that can change while the user is elsewhere.
  useEventListener(window, 'focus', () => { void follow(bridge?.get()) })

  return {
    state,

    /**
     * Whether the last choice could not be saved.
     */
    failed,

    /**
     * The first state, once known.
     */
    load,

    /**
     * Choose whether the server goes on after the app quits.
     */
    setKeepRunning: (enabled: boolean) => save(bridge?.setKeepRunning(enabled)),

    /**
     * Choose how Sandpost starts at login. Anything else changes nothing, such as the empty value of a
     * toggle group whose active button is pressed again.
     */
    chooseLoginStart: async (value: unknown): Promise<void> => {
      const choice = LOGIN_STARTS.find((known) => known === value)
      if (choice) await save(bridge?.setLoginStart(choice))
    },

    /**
     * Save the answers of the first start, reporting whether that worked.
     */
    welcome: (choices: BackgroundChoices) => follow(bridge?.welcome(choices))
  }
}
