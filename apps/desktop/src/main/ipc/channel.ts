import type { IpcMain, WebContents, WebFrameMain } from 'electron'
import type { DesktopRuntime } from './runtime'

/**
 * What every channel handler receives before the renderer's arguments.
 */
export interface ChannelContext {
  runtime: DesktopRuntime
  sender: WebContents
}

/**
 * Register one `sandpost:` channel.
 *
 * The argument types a handler declares describe what the preload sends; nothing checks them here.
 * Handlers name each argument they forward, and Rust checks its shape, bounds and permissions.
 */
export type RegisterChannel = (
  name: string,
  handler: (context: ChannelContext, ...values: any[]) => unknown,
) => void

/**
 * Build the registration function whose channels answer only the application's own window.
 */
export function trustedChannels(
  ipcMain: IpcMain,
  getRuntime: () => DesktopRuntime | undefined,
  isTrusted: (sender: WebContents, frame: WebFrameMain | null) => boolean,
): RegisterChannel {
  return (name, handler) => {
    ipcMain.handle(`sandpost:${name}`, async (event, ...values) => {
      if (!isTrusted(event.sender, event.senderFrame)) throw new Error('Untrusted IPC sender')
      const runtime = getRuntime()
      if (!runtime) throw new Error('Sandpost runtime is not ready')
      return handler({ runtime, sender: event.sender }, ...values)
    })
  }
}
