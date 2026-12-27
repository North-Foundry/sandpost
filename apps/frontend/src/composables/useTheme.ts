import { computed, watch } from 'vue'
import { createSharedComposable, useColorMode, useStorage } from '@vueuse/core'
import {
  accentFor, defineThemes, drawnScheme, sandpostTheme, themes, type Theme, type ThemeAccent
} from '@north-foundry/web-ui/themes'

export const COLOR_MODES = ['light', 'dark', 'auto'] as const
export type ColorMode = typeof COLOR_MODES[number]

/**
 * Sandpost without its `bold` accent, which the library keeps for the website.
 */
const applicationTheme: Theme = { ...sandpostTheme, accents: undefined }

/**
 * The library's themes with Sandpost's own first. The first one is what a device shows until its user
 * picks another.
 */
export const { themes: availableThemes, themeFor } = defineThemes([applicationTheme, ...themes])

/**
 * Wait for the list a theme was picked from to close. Themes animate it differently, and one that
 * changes halfway through closing never reports its end: the list would stay and block the page.
 */
async function listsClosed(): Promise<void> {
  const deadline = Date.now() + 600
  while (Date.now() < deadline && document.querySelector('[data-slot="select-content"]')) {
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
}

/**
 * Put a theme on the document once its stylesheet is there, so it never shows half dressed.
 */
async function applyTheme(theme: Theme, accent: ThemeAccent | undefined, current: () => boolean): Promise<void> {
  try {
    await theme.load?.()
  }
  catch (error) {
    console.error(`The ${theme.name} theme could not be loaded.`, error)
    return
  }
  if (typeof document === 'undefined') return
  await listsClosed()
  if (!current()) return

  const { dataset } = document.documentElement
  if (theme.load) dataset.theme = theme.value
  else delete dataset.theme
  if (accent) dataset.accent = accent.value
  else delete dataset.accent
}

/**
 * Shares the appearance saved on this device: the light or dark mode, which follows the system by
 * default, the theme and the accent picked for each theme that has any. The document carries what
 * the shared library reads: the class `paper` or `dark`, `data-theme` and `data-accent`.
 */
export const useTheme = createSharedComposable(() => {
  const { store, state } = useColorMode({
    attribute: 'class',
    modes: { light: 'paper', dark: 'dark' },
    storageKey: 'sandpost.theme'
  })
  const storedTheme = useStorage<string>('sandpost.themeName', '')
  const storedAccents = useStorage<Record<string, string>>('sandpost.themeAccents', {})

  const mode = computed<ColorMode>({
    get: () => COLOR_MODES.find((choice) => choice === store.value) ?? 'auto',
    set: (value) => { store.value = value }
  })
  const theme = computed<Theme>(() => themeFor(storedTheme.value))
  const accent = computed<ThemeAccent | undefined>(() => accentFor(theme.value, storedAccents.value[theme.value.value]))

  /**
   * The chosen mode, resolved from the system when it follows it.
   */
  const darkMode = computed(() => state.value === 'dark')

  /**
   * What is on screen, for content outside the theme such as the email inspector.
   */
  const isDark = computed(() => drawnScheme(theme.value, accent.value, darkMode.value ? 'dark' : 'light') === 'dark')

  let applied = Promise.resolve()
  watch([theme, accent], ([nextTheme, nextAccent]) => {
    applied = applyTheme(nextTheme, nextAccent, () => theme.value === nextTheme && accent.value === nextAccent)
  }, { immediate: true, flush: 'sync' })

  /**
   * Choose a theme; each keeps the accent picked for it.
   */
  function chooseTheme(value: string): void {
    storedTheme.value = themeFor(value).value
  }

  /**
   * Choose an accent of the current theme.
   */
  function chooseAccent(value: string): void {
    storedAccents.value = { ...storedAccents.value, [theme.value.value]: value }
  }

  /**
   * Choose a mode from a control. Anything else keeps the current one, such as the empty value of a
   * toggle group whose active button is pressed again.
   */
  function chooseMode(value: unknown): void {
    mode.value = COLOR_MODES.find((choice) => choice === value) ?? mode.value
  }

  /**
   * Switch to the opposite of the current mode, whether it was chosen or came from the system.
   */
  function toggleMode(): void {
    mode.value = darkMode.value ? 'light' : 'dark'
  }

  return {
    accent, chooseAccent, chooseMode, chooseTheme, darkMode, isDark, mode, theme, toggleMode,

    /**
     * Wait for the theme in progress, so the first paint already has it.
     */
    ready: () => applied
  }
})
