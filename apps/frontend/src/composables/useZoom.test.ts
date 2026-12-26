import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useZoom, ZOOM_RANGE } from './useZoom'

const storage = vi.hoisted(() => new Map<string, import('vue').Ref<unknown>>())

/*
 * What is saved on the device outlives the composable.
 */
vi.mock('@vueuse/core', async () => {
  const { ref } = await import('vue')
  return {
    createSharedComposable: <T>(composable: T) => composable,
    useStorage: (key: string, initial: unknown) => {
      if (!storage.has(key)) storage.set(key, ref(initial))
      return storage.get(key)!
    },
  }
})

const setZoom = vi.fn(async (_factor: number) => {})
const setProperty = vi.fn()

describe('interface size', () => {
  beforeEach(() => {
    storage.clear()
    setZoom.mockClear()
    setProperty.mockClear()
    vi.stubGlobal('window', { sandpost: { window: { setZoom } } })
    vi.stubGlobal('document', { documentElement: { style: { setProperty } } })
  })
  afterEach(() => { vi.unstubAllGlobals() })

  it('starts at the normal size, replacing any size left by the old menu', async () => {
    const zoom = useZoom()
    await zoom.ready()
    expect(zoom.level.value).toBe(100)
    expect(setZoom.mock.calls).toEqual([[1]])
    expect(setProperty).toHaveBeenCalledWith('--interface-zoom', '1')
  })

  it('applies and remembers a size', async () => {
    const zoom = useZoom()
    zoom.level.value = 130
    await zoom.ready()
    expect(setZoom).toHaveBeenLastCalledWith(1.3)
    expect(setProperty).toHaveBeenLastCalledWith('--interface-zoom', '1.3')
    expect(useZoom().level.value).toBe(130)
  })

  it.each([[1000, ZOOM_RANGE.max], [1, ZOOM_RANGE.min], [125, 130], [Number.NaN, 100], ['big', 100]])('turns a saved %s into a size on offer', (saved, size) => {
    useZoom()
    storage.get('sandpost.zoom')!.value = saved
    expect(useZoom().level.value).toBe(size)
  })

  it('does not block the app when the size cannot change', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    setZoom.mockRejectedValueOnce(new Error('refused'))
    await expect(useZoom().ready()).resolves.toBeUndefined()
    expect(logged).toHaveBeenCalledOnce()
    logged.mockRestore()
  })
})
