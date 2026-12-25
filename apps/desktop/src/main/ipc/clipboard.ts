import type { RegisterChannel } from './channel.js'

/**
 * Upper bound on clipboard text the renderer may write, in UTF-16 units.
 */
const MAXIMUM_CLIPBOARD_LENGTH = 1_048_576

/**
 * Register clipboard writes, checked here because they never reach the Rust runtime.
 */
export function registerClipboardChannels(register: RegisterChannel, writeClipboard: (text: string) => Promise<void>): void {
  register('clipboard:write', (_context, text: unknown) => {
    if (typeof text !== 'string' || text.length > MAXIMUM_CLIPBOARD_LENGTH) throw new TypeError('Invalid clipboard text')
    return writeClipboard(text)
  })
}
