import type { RegisterChannel } from './channel'

/**
 * Register the request to bring the window forward, made when a notification is clicked.
 */
export function registerWindowChannels(register: RegisterChannel, showWindow: () => Promise<void>): void {
  register('window:show', () => showWindow())
}
