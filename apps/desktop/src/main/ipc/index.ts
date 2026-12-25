import type { IpcMain, WebContents, WebFrameMain } from 'electron'
import { registerAdministrationChannels } from './administration.js'
import { trustedChannels } from './channel.js'
import { registerClipboardChannels } from './clipboard.js'
import { registerImapChannels } from './imap.js'
import { registerMailboxChannels } from './mailbox.js'
import { registerMenuChannels } from './menu.js'
import { registerMessageChannels } from './messages.js'
import { registerOutboundChannels } from './outbound.js'
import { registerPersonaChannels } from './personas.js'
import type { DesktopRuntime } from './runtime.js'
import { registerSessionChannels } from './session.js'
import { registerSmtpChannels } from './smtp.js'

export type { DesktopRuntime } from './runtime.js'

/**
 * Register every channel the preload can call, one file per area.
 *
 * This process checks who is calling; the Rust runtime checks what is asked, with the same rules as
 * the HTTP API. Do not repeat those rules here: two copies drift apart.
 */
export function registerDesktopIpc(
  ipcMain: IpcMain,
  getRuntime: () => DesktopRuntime | undefined,
  isTrusted: (sender: WebContents, frame: WebFrameMain | null) => boolean,
  subscribers: Map<WebContents, number>,
  writeClipboard: (text: string) => Promise<void>,
  updateMenu: (state: unknown) => void,
): void {
  const register = trustedChannels(ipcMain, getRuntime, isTrusted)
  registerSessionChannels(register, subscribers)
  registerMailboxChannels(register)
  registerMessageChannels(register)
  registerPersonaChannels(register)
  registerImapChannels(register)
  registerAdministrationChannels(register)
  registerSmtpChannels(register)
  registerOutboundChannels(register)
  registerClipboardChannels(register, writeClipboard)
  registerMenuChannels(register, updateMenu)
}
