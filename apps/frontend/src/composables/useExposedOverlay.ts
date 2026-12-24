import type { Ref } from 'vue'
import { useId, watch } from 'vue'

/**
 * Keep a select or popover readable by assistive technology when it opens inside a dialog.
 *
 * The shared library leaves an empty wrapper for each overlay in the document body. A modal dialog
 * marks that wrapper `aria-hidden` when it opens, and the overlay's content later inherits it.
 * Bind the returned value to the overlay content's `data-overlay` attribute.
 */
export function useExposedOverlay(open: Ref<boolean>): string {
  const identifier = useId()

  /**
   * Clear the inherited attribute, checking again each frame until the content is mounted.
   */
  function expose(): void {
    if (!open.value) return
    const content = document.querySelector(`[data-overlay="${identifier}"]`)
    if (!content) {
      requestAnimationFrame(expose)
      return
    }
    content.closest('[aria-hidden="true"]')?.removeAttribute('aria-hidden')
  }

  watch(open, expose, { flush: 'post' })
  return identifier
}
