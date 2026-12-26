import type { RegisterChannel } from './channel'

/**
 * Sizes of the interface that keep it usable; the settings offer a few between them.
 */
const SMALLEST_ZOOM = 0.5
const LARGEST_ZOOM = 3

/**
 * Register the requests about the window itself: to bring it forward, made when a notification is
 * clicked, and to size its interface.
 */
export function registerWindowChannels(
  register: RegisterChannel,
  showWindow: () => Promise<void>,
  zoomWindow: (factor: number) => void,
): void {
  register('window:show', () => showWindow())
  register('window:zoom', (_context, factor: unknown) => {
    if (typeof factor !== 'number' || !(factor >= SMALLEST_ZOOM && factor <= LARGEST_ZOOM)) throw new TypeError('Invalid zoom factor')
    zoomWindow(factor)
  })
}
