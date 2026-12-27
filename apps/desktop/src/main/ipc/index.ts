import type { IpcMain, WebContents, WebFrameMain } from 'electron'
import { registerAccessTokenChannels } from './access-tokens'
import { registerAdministrationChannels } from './administration'
import { registerBackgroundChannels, type BackgroundControl } from './background'
import { trustedChannels } from './channel'
import { registerClipboardChannels } from './clipboard'
import { registerImapChannels } from './imap'
import { registerLogChannels } from './logs'
import { registerMailboxChannels } from './mailbox'
import { registerMenuChannels } from './menu'
import { registerMessageChannels } from './messages'
import { registerOutboundChannels } from './outbound'
import { registerPersonaChannels } from './personas'
import type { DesktopRuntime } from './runtime'
import { registerSessionChannels } from './session'
import { registerSmtpChannels } from './smtp'
import { registerSpamEngineChannels } from './spam-engines'
import { registerWindowChannels } from './window'

export type { DesktopRuntime } from './runtime'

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
  showWindow: () => Promise<void>,
  zoomWindow: (factor: number) => void,
  background: BackgroundControl,
  openFolder: (path: string) => Promise<void>,
  openPage: (address: string) => Promise<void>,
): void {
  const register = trustedChannels(ipcMain, getRuntime, isTrusted)
  registerSessionChannels(register, subscribers)
  registerMailboxChannels(register)
  registerMessageChannels(register)
  registerPersonaChannels(register)
  registerImapChannels(register)
  registerAccessTokenChannels(register)
  registerAdministrationChannels(register)
  registerSmtpChannels(register)
  registerOutboundChannels(register)
  registerSpamEngineChannels(register, openFolder)
  registerClipboardChannels(register, writeClipboard)
  registerLogChannels(register, openPage)
  registerMenuChannels(register, updateMenu)
  registerWindowChannels(register, showWindow, zoomWindow)
  registerBackgroundChannels(register, background)
}
