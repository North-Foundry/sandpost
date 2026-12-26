import { computed, type ComputedRef } from 'vue'
import { StorageSerializers, useMediaQuery, useStorage } from '@vueuse/core'

/**
 * The narrowest the message list can get, in pixels.
 */
export const MINIMUM_LIST_WIDTH = 304

/**
 * What the open message always keeps, in percent of the space it shares with the list: more than
 * half, so it stays the wider of the two in any window. It is also what limits the list.
 */
export const MINIMUM_MESSAGE_SHARE = 55

/**
 * The width of the list until it is resized: more in a window that has room for it.
 */
const DEFAULT_LIST_WIDTH = 352
const WIDE_WINDOW_LIST_WIDTH = 416

/**
 * The width of the message list chosen on this device, in pixels. It is kept as chosen, even when
 * the window has no room for it, so the list takes it back once the window grows.
 */
export function useMessageListWidth(): {
  width: ComputedRef<number>,

  /**
   * Keep a width the user has chosen.
   */
  remember: (width: number) => void
} {
  const stored = useStorage<number | null>('sandpost.mail.listWidth', null, undefined, { serializer: StorageSerializers.number })
  const wideWindow = useMediaQuery('(min-width: 1280px)')

  return {
    width: computed(() => {
      if (stored.value === null || !Number.isFinite(stored.value)) return wideWindow.value ? WIDE_WINDOW_LIST_WIDTH : DEFAULT_LIST_WIDTH
      return Math.max(MINIMUM_LIST_WIDTH, stored.value)
    }),
    remember: (width) => { stored.value = Math.round(width) }
  }
}
