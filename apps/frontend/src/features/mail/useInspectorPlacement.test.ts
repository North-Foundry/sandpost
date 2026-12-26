import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useInspectorPlacement } from './useInspectorPlacement'

const device = vi.hoisted(() => ({ saved: new Map<string, import('vue').Ref<unknown>>() }))

/*
 * What is saved on the device outlives the composable.
 */
vi.mock('@vueuse/core', async () => {
  const { ref } = await import('vue')
  return {
    StorageSerializers: {},
    useStorage: (key: string, initial: unknown) => {
      if (!device.saved.has(key)) device.saved.set(key, ref(initial))
      return device.saved.get(key)
    }
  }
})

describe('inspector placement', () => {
  beforeEach(() => device.saved.clear())

  it('opens in a window first, then remembers the chosen place and height', () => {
    const first = useInspectorPlacement()
    expect([first.docked.value, first.height.value]).toEqual([false, 45])
    first.docked.value = true
    first.height.value = 60.4

    const next = useInspectorPlacement()
    expect([next.docked.value, next.height.value]).toEqual([true, 60])
  })

  it.each([[95, 75], [2, 20], [Number.NaN, 45]])('never uses a saved height of %s as it is', (saved, expected) => {
    const { height } = useInspectorPlacement()
    height.value = saved
    expect(height.value).toBe(expected)
  })
})
