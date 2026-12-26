import { computed, type Ref } from 'vue'
import { StorageSerializers, useStorage } from '@vueuse/core'

/**
 * What the message and a docked inspector always keep, in percent of the height they share.
 */
export const MINIMUM_MESSAGE_HEIGHT = 25
export const MINIMUM_INSPECTOR_HEIGHT = 20

const DEFAULT_INSPECTOR_HEIGHT = 45

/**
 * Where the email inspector opens on this device: docked below the message, or in its own window
 * until that is chosen, with the height of the docked one in percent.
 */
export function useInspectorPlacement(): {
  docked: Ref<boolean>,
  height: Ref<number>
} {
  const docked = useStorage('sandpost.mail.inspectorDocked', false)
  const stored = useStorage<number | null>('sandpost.mail.inspectorHeight', null, undefined, { serializer: StorageSerializers.number })

  return {
    docked,
    height: computed({
      get: () => stored.value === null || !Number.isFinite(stored.value)
        ? DEFAULT_INSPECTOR_HEIGHT
        : Math.min(100 - MINIMUM_MESSAGE_HEIGHT, Math.max(MINIMUM_INSPECTOR_HEIGHT, stored.value)),
      set: (height) => { stored.value = Math.round(height) }
    })
  }
}
