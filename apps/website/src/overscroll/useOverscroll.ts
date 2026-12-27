import { onBeforeUnmount, onMounted } from 'vue'

/**
 * Tell the stylesheet which end of the page is nearer, in `data-overscroll` on the root element, so
 * that pulling the page past an end shows the colour of that end. The colour changes halfway, where
 * the page covers it.
 */
export function useOverscroll(): void {
  const leaving = new AbortController()

  onMounted(() => {
    const root = document.documentElement

    /**
     * Match the root to the page's current position.
     */
    function update(): void {
      root.dataset.overscroll = scrollY > (root.scrollHeight - innerHeight) / 2 ? 'bottom' : 'top'
    }

    addEventListener('scroll', update, { passive: true, signal: leaving.signal })
    addEventListener('resize', update, { signal: leaving.signal })
    update()
  })
  onBeforeUnmount(() => {
    leaving.abort()
    delete document.documentElement.dataset.overscroll
  })
}
