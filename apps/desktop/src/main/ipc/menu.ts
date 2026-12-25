import type { RegisterChannel } from './channel.js'

/**
 * Register the interface's reports of what the native menu may offer; the menu checks their content.
 */
export function registerMenuChannels(register: RegisterChannel, updateMenu: (state: unknown) => void): void {
  register('menu:update', (_context, state: unknown) => updateMenu(state))
}
