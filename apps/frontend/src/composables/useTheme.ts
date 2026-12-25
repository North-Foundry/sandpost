import { computed } from 'vue'
import { createSharedComposable, useColorMode } from '@vueuse/core'

export const COLOR_MODES = ['light', 'dark', 'auto'] as const
export type ColorMode = typeof COLOR_MODES[number]

/**
 * Shares the light or dark mode saved on this device, which follows the system by default.
 */
export const useTheme = createSharedComposable(() => {
  const { store, state } = useColorMode({
    attribute: 'class',
    modes: { light: 'paper', dark: 'dark' },
    storageKey: 'sandpost.theme',
  })

  const mode = computed<ColorMode>({
    get: () => COLOR_MODES.find((choice) => choice === store.value) ?? 'auto',
    set: (value) => { store.value = value },
  })

  /**
   * The chosen mode, resolved from the system when it follows it.
   */
  const isDark = computed(() => state.value === 'dark')

  /**
   * Switch to the opposite of the current mode, whether it was chosen or came from the system.
   */
  function toggleTheme(): void {
    mode.value = isDark.value ? 'light' : 'dark'
  }

  return { isDark, mode, toggleTheme }
})
