import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'

/**
 * The ground of a section, which it names in `data-surface`.
 */
export type Surface = 'cobalt' | 'gold' | 'night'

/**
 * Follow the section under a fixed header, so the header can take its colours, and whether the page has
 * moved from its top.
 */
export function useHeader(header: Readonly<Ref<HTMLElement | null>>): {
  surface: Readonly<Ref<Surface>>
  scrolled: Readonly<Ref<boolean>>
} {
  const surface = ref<Surface>('cobalt')
  const scrolled = ref(false)
  const leaving = new AbortController()

  onMounted(() => {
    const sections = [...document.querySelectorAll<HTMLElement>('[data-surface]')]

    /**
     * Match the header to the page's current position.
     */
    function update(): void {
      const middle = (header.value?.offsetHeight ?? 0) / 2
      const current = sections.findLast((section) => section.getBoundingClientRect().top <= middle)
      surface.value = (current?.dataset.surface ?? 'cobalt') as Surface
      scrolled.value = scrollY > 8
    }

    addEventListener('scroll', update, { passive: true, signal: leaving.signal })
    addEventListener('resize', update, { signal: leaving.signal })
    update()
  })
  onBeforeUnmount(() => leaving.abort())

  return { surface: readonly(surface), scrolled: readonly(scrolled) }
}
