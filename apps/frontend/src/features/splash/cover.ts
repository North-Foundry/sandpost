/**
 * The blue the opening animation starts from. The desktop app's first window shows it from the moment
 * it opens.
 */
export const COVER_COLOR = '#0e1b37'

/**
 * Hides the page while it is being prepared, before any of our scripts run: without it the window
 * would flash the unthemed page, then the app, before the animation. The preload adds it to the first
 * window; `liftCover` takes it off.
 */
export const COVER_STYLE = `:root:not([data-uncovered])::after {
  content: ""; position: fixed; inset: 0; z-index: 2147483647; background: ${COVER_COLOR};
}`

/**
 * Show the page: the app, or the animation that now covers it.
 */
export function liftCover(): void {
  document.documentElement.dataset.uncovered = ''
}
