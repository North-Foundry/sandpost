import { onBeforeUnmount, onMounted, readonly, ref, type Ref } from 'vue'
import { slideOffset } from './slideOffset'

/**
 * The ground of a section, which it names in `data-surface`.
 */
export type Surface = 'cobalt' | 'gold' | 'night'

/**
 * How far the page moves before the header narrows, in pixels.
 */
const MOVED = 8

/**
 * How far down the window the reader is taken to be looking, as a share of its height.
 */
const READING_LINE = 0.4

/**
 * How the header stood on the page just left, so that the next one starts from there and moves into its
 * own place: the distance from the window's left edge at which the logo began and the links ended, and
 * whether the page had moved.
 */
const previous: { logoLeft?: number, linksRight?: number, scrolled: boolean } = { scrolled: false }

/**
 * Follow the page under the header: the ground of the section below it, whose colours a floating header
 * takes, the section being read, by its `id`, and whether the page has moved from its top. The logo
 * and the links slide from their places on the page before.
 */
export function useHeader(
  header: Readonly<Ref<HTMLElement | null>>,
  logo: Readonly<Ref<HTMLElement | null>>,
  navigation: Readonly<Ref<HTMLElement | null>>,
  floating: boolean,
): {
  surface: Readonly<Ref<Surface>>
  section: Readonly<Ref<string | undefined>>
  scrolled: Readonly<Ref<boolean>>
} {
  const surface = ref<Surface>('cobalt')
  const section = ref<string>()
  const scrolled = ref(previous.scrolled)
  const leaving = new AbortController()

  /**
   * Slide a part of the header from where the last page had it, at the pace the stylesheet gives it.
   */
  function slide(element: HTMLElement, from: number | undefined, to: number): void {
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
    const offset = slideOffset(from, to, reducedMotion)
    if (offset === 0) return
    const { transitionDuration, transitionTimingFunction } = getComputedStyle(element)
    element.animate([{ transform: `translateX(${offset}px)` }, { transform: 'none' }], {
      duration: Number.parseFloat(transitionDuration) * 1000,
      easing: transitionTimingFunction,
    })
  }

  onMounted(() => {
    const surfaces = [...document.querySelectorAll<HTMLElement>('[data-surface]')]
    const sections = floating ? [...document.querySelectorAll<HTMLElement>('section[id]')] : []

    /**
     * Match the header to the page's current position.
     */
    function update(): void {
      const middle = (header.value?.offsetHeight ?? 0) / 2
      const below = surfaces.findLast((element) => element.getBoundingClientRect().top <= middle)
      surface.value = (below?.dataset.surface ?? 'cobalt') as Surface

      const line = innerHeight * READING_LINE
      section.value = sections.find((element) => {
        const { top, bottom } = element.getBoundingClientRect()
        return top <= line && bottom > line
      })?.id
      scrolled.value = scrollY > MOVED
    }

    if (logo.value) slide(logo.value, previous.logoLeft, logo.value.getBoundingClientRect().left)
    if (navigation.value) slide(navigation.value, previous.linksRight, navigation.value.getBoundingClientRect().right)
    // The home page scrolls smoothly, so without this it would fly up from where the last page was read.
    if (floating && previous.logoLeft !== undefined) scrollTo({ top: 0, behavior: 'instant' })

    addEventListener('scroll', update, { passive: true, signal: leaving.signal })
    addEventListener('resize', update, { signal: leaving.signal })
    update()
  })
  onBeforeUnmount(() => {
    previous.logoLeft = logo.value?.getBoundingClientRect().left
    previous.linksRight = navigation.value?.getBoundingClientRect().right
    previous.scrolled = scrolled.value
    leaving.abort()
  })

  return { surface: readonly(surface), section: readonly(section), scrolled: readonly(scrolled) }
}
