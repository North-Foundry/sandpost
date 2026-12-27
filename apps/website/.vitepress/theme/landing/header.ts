/**
 * Keep the fixed header readable over every section: once the page moves it turns to blurred glass in
 * the colour of the section under it, which `data-surface` names. Aborting the signal stops it.
 */
export function mountHeader(signal: AbortSignal): void {
  const header = document.querySelector<HTMLElement>('[data-header]')
  if (!header) return
  const surfaces = [...document.querySelectorAll<HTMLElement>('[data-surface]')]

  /**
   * Match the header to the page's current position.
   */
  function update(): void {
    const middle = header!.offsetHeight / 2
    const current = surfaces.findLast((surface) => surface.getBoundingClientRect().top <= middle)
    header!.dataset.over = current?.dataset.surface ?? 'cobalt'
    header!.toggleAttribute('data-scrolled', scrollY > 8)
  }

  addEventListener('scroll', update, { passive: true, signal })
  addEventListener('resize', update, { signal })
  update()
}
