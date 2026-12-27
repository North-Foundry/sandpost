import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { availableThemes, useTheme } from './useTheme'

const load = vi.hoisted(() => vi.fn(async () => {}))
const storage = vi.hoisted(() => new Map<string, import('vue').Ref<unknown>>())

/*
 * What is saved on the device outlives the composable; the system asks for the light mode.
 */
vi.mock('@vueuse/core', async () => {
  const { computed, ref } = await import('vue')
  const useStorage = (key: string, initial: unknown) => {
    if (!storage.has(key)) storage.set(key, ref(initial))
    return storage.get(key)!
  }
  return {
    createSharedComposable: <T>(composable: T) => composable,
    useStorage,
    useColorMode: () => {
      const store = useStorage('mode', 'auto')
      return Object.assign(store, { store, state: computed(() => store.value === 'auto' ? 'light' : store.value) })
    }
  }
})
vi.mock('@north-foundry/web-ui/themes', async (importOriginal) => {
  const themes = [
    { value: 'plain', name: 'Plain' },
    { value: 'sandpost', name: 'Sandpost', accents: [{ value: 'default', name: 'Default' }, { value: 'bold', name: 'Bold' }], load },
    { value: 'metal', name: 'Metal', accents: [{ value: 'silver', name: 'Silver' }, { value: 'black', name: 'Black', scheme: 'dark' }], schemes: false, load }
  ]
  return {
    ...await importOriginal<typeof import('@north-foundry/web-ui/themes')>(),
    themes,
    sandpostTheme: themes[1]
  }
})

/**
 * A new start of the composable, as after reloading the page: only what is saved stays.
 */
async function start() {
  const theme = useTheme()
  await theme.ready()
  return theme
}

describe('useTheme', () => {
  beforeEach(() => {
    storage.clear()
    load.mockReset().mockResolvedValue(undefined)
    vi.stubGlobal('document', { documentElement: { dataset: {} }, querySelector: () => null })
  })

  afterEach(() => vi.unstubAllGlobals())

  it('offers Sandpost first and the others in the order of the library', () => {
    expect(availableThemes.map(({ value }) => value)).toEqual(['sandpost', 'plain', 'metal'])
  })

  it('leaves out the accent of Sandpost that is only for the website', async () => {
    storage.set('sandpost.themeAccents', (await import('vue')).ref({ sandpost: 'bold' }))
    expect(availableThemes[0].accents).toBeUndefined()
    await start()
    expect(document.documentElement.dataset.accent).toBeUndefined()
  })

  it('shows Sandpost when the saved theme is gone from the library', async () => {
    const theme = await start()
    theme.chooseTheme('metal')
    storage.get('sandpost.themeName')!.value = 'nova'
    expect((await start()).theme.value.value).toBe('sandpost')
  })

  it('keeps the default theme of the library when it was picked', async () => {
    const theme = await start()
    theme.chooseTheme('plain')
    await theme.ready()
    expect(document.documentElement.dataset.theme).toBeUndefined()
    expect((await start()).theme.value.value).toBe('plain')
  })

  it('puts the chosen theme on the document and keeps it after a reload', async () => {
    const theme = await start()
    expect(document.documentElement.dataset.theme).toBe('sandpost')

    theme.chooseTheme('metal')
    await theme.ready()
    expect(document.documentElement.dataset).toMatchObject({ theme: 'metal', accent: 'silver' })

    delete document.documentElement.dataset.theme
    expect((await start()).theme.value.value).toBe('metal')
    expect(document.documentElement.dataset.theme).toBe('metal')
  })

  it('reports the scheme an accent is drawn in, whatever the mode', async () => {
    const theme = await start()
    theme.mode.value = 'light'
    theme.chooseTheme('metal')
    theme.chooseAccent('black')
    await theme.ready()
    expect(theme.isDark.value).toBe(true)
    expect(theme.darkMode.value).toBe(false)
    expect(document.documentElement.dataset.accent).toBe('black')
  })

  it('takes every mode, back to the system one included, and ignores an empty choice', async () => {
    const theme = await start()
    theme.chooseMode('dark')
    expect(theme.darkMode.value).toBe(true)
    theme.chooseMode(undefined)
    expect(theme.mode.value).toBe('dark')
    theme.chooseMode('auto')
    expect(theme.mode.value).toBe('auto')
    expect(theme.darkMode.value).toBe(false)
  })

  it('keeps the current look when a theme cannot be loaded', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const theme = await start()
    load.mockRejectedValue(new Error('offline'))
    theme.chooseTheme('metal')
    await theme.ready()
    expect(document.documentElement.dataset.theme).toBe('sandpost')
    expect(error).toHaveBeenCalled()
    error.mockRestore()
  })
})
