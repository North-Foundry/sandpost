import { computed, watch } from 'vue'
import { createSharedComposable, useStorage } from '@vueuse/core'

/**
 * The sizes browsers step through, in percent; below 75% text is too small to
 * read, above 150% too little fits in the window.
 */
export const ZOOM_LEVELS = [75, 80, 90, 100, 110, 125, 150] as const
export type ZoomLevel = typeof ZOOM_LEVELS[number]

const NORMAL_ZOOM: ZoomLevel = 100

/**
 * Size the window's contents, and tell the stylesheet, which keeps room for the window controls: the
 * system draws those at their own size.
 */
async function applyZoom(level: ZoomLevel): Promise<void> {
  const factor = level / 100
  try {
    await window.sandpost?.window?.setZoom(factor)
    document.documentElement.style.setProperty('--interface-zoom', String(factor))
  } catch (error) { console.error('The interface size could not be changed.', error) }
}

/**
 * Shares the size of the interface saved on this device. Only the desktop app has it: browsers have
 * a zoom of their own.
 */
export const useZoom = createSharedComposable(() => {
  const stored = useStorage<number>('sandpost.zoom', NORMAL_ZOOM)
  const level = computed<ZoomLevel>(() => ZOOM_LEVELS.find((candidate) => candidate === stored.value) ?? NORMAL_ZOOM)
  const smaller = computed(() => ZOOM_LEVELS[ZOOM_LEVELS.indexOf(level.value) - 1])
  const larger = computed(() => ZOOM_LEVELS[ZOOM_LEVELS.indexOf(level.value) + 1])

  let applied = Promise.resolve()
  watch(level, (next) => { applied = applied.then(() => applyZoom(next)) }, { immediate: true, flush: 'sync' })

  return {
    level, smaller, larger,

    /**
     * Take the next smaller size, if any.
     */
    zoomOut: () => { stored.value = smaller.value ?? level.value },

    /**
     * Take the next larger size, if any.
     */
    zoomIn: () => { stored.value = larger.value ?? level.value },

    /**
     * Wait for the size in progress, so the first paint already has it.
     */
    ready: () => applied,
  }
})
