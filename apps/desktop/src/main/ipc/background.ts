import type { BackgroundState } from '../../../../frontend/src/api/desktop'
import type { RegisterChannel } from './channel'

/**
 * Whether the server goes on after the app quits, as the main process manages it.
 */
export interface BackgroundControl {
  /**
   * Report the current choice, or null where the server always ends with the app.
   */
  state(): BackgroundState | null

  /**
   * Save and apply a new choice.
   */
  setKeepRunning(enabled: boolean): void

  /**
   * Ask the system to start the server at login, or not to.
   */
  setOpenAtLogin(enabled: boolean): void
}

/**
 * Register the settings about running in the background.
 */
export function registerBackgroundChannels(register: RegisterChannel, background: BackgroundControl): void {
  register('background:get', () => background.state())
  register('background:keep-running', (_context, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new TypeError('Invalid background choice')
    background.setKeepRunning(enabled)
    return background.state()
  })
  register('background:open-at-login', (_context, enabled: unknown) => {
    if (typeof enabled !== 'boolean') throw new TypeError('Invalid background choice')
    background.setOpenAtLogin(enabled)
    return background.state()
  })
}
