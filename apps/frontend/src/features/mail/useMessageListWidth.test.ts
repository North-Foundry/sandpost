import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MINIMUM_LIST_WIDTH, useMessageListWidth } from './useMessageListWidth'

const device = vi.hoisted(() => ({
  stored: undefined as unknown as import('vue').Ref<number | null>,
  wideWindow: undefined as unknown as import('vue').Ref<boolean>
}))

/*
 * What is saved on the device outlives the composable.
 */
vi.mock('@vueuse/core', async () => {
  const { ref } = await import('vue')
  device.stored = ref(null)
  device.wideWindow = ref(false)
  return {
    StorageSerializers: {},
    useMediaQuery: () => device.wideWindow,
    useStorage: () => device.stored
  }
})

describe('message list width', () => {
  beforeEach(() => {
    device.stored.value = null
    device.wideWindow.value = false
  })

  it('follows the window until the list is resized', () => {
    const { width } = useMessageListWidth()
    expect(width.value).toBe(352)
    device.wideWindow.value = true
    expect(width.value).toBe(416)
  })

  it('remembers the chosen width whatever the window', () => {
    useMessageListWidth().remember(500.4)
    const { width } = useMessageListWidth()
    expect(width.value).toBe(500)
    device.wideWindow.value = true
    expect(width.value).toBe(500)
  })

  it.each([[0, MINIMUM_LIST_WIDTH], [-20, MINIMUM_LIST_WIDTH], [Number.NaN, 352]])('never uses a saved %s as it is', (saved, expected) => {
    device.stored.value = saved
    expect(useMessageListWidth().width.value).toBe(expected)
  })
})
