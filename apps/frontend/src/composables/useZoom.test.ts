import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useZoom, ZOOM_LEVELS } from './useZoom'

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

  it('steps through every size, stops at both ends and is remembered', async () => {
    const zoom = useZoom()
    for (let step = 0; step < ZOOM_LEVELS.length; step += 1) zoom.zoomIn()
    expect(zoom.level.value).toBe(150)
    expect(zoom.larger.value).toBeUndefined()
    for (let step = 0; step < ZOOM_LEVELS.length; step += 1) zoom.zoomOut()
    expect(zoom.level.value).toBe(75)
    expect(zoom.smaller.value).toBeUndefined()
    await zoom.ready()
    expect(setZoom).toHaveBeenLastCalledWith(0.75)
    expect(useZoom().level.value).toBe(75)
  })

  it('ignores a saved size that is not on the list', () => {
    useZoom().zoomIn()
    storage.get('sandpost.zoom')!.value = 1000
    expect(useZoom().level.value).toBe(100)
  })

  it('does not block the app when the size cannot change', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    setZoom.mockRejectedValueOnce(new Error('refused'))
    await expect(useZoom().ready()).resolves.toBeUndefined()
    expect(logged).toHaveBeenCalledOnce()
    logged.mockRestore()
  })
})
