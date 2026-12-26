import { computed, watch } from 'vue'
import { createSharedComposable, useStorage } from '@vueuse/core'

/**
 * The sizes on offer, in percent: below the smallest text is too small to read, above the largest
 * too little fits in the window.
 */
export const ZOOM_RANGE = { min: 70, max: 150, step: 10 } as const

const NORMAL_ZOOM = 100

/**
 * The size on offer closest to a number, or the normal one when it is not a number.
 */
function closestSize(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return NORMAL_ZOOM
  const { min, max, step } = ZOOM_RANGE
  return Math.min(max, Math.max(min, Math.round(value / step) * step))
}

/**
 * Size the window's contents, and tell the stylesheet, which keeps room for the window controls: the
 * system draws those at their own size.
 */
async function applyZoom(level: number): Promise<void> {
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
  const level = computed({
    get: () => closestSize(stored.value),
    set: (value) => { stored.value = closestSize(value) },
  })

  let applied = Promise.resolve()
  watch(level, (next) => { applied = applied.then(() => applyZoom(next)) }, { immediate: true, flush: 'sync' })

  return {
    level,

    /**
     * Wait for the size in progress, so the first paint already has it.
     */
    ready: () => applied,
  }
})
