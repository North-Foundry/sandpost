import type { BackgroundState, LoginStart } from '../../../../frontend/src/api/desktop'
import { isLoginStart } from '../login-item'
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
   * Save and apply what happens at login.
   */
  setLoginStart(choice: LoginStart): void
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
  register('background:login-start', (_context, choice: unknown) => {
    if (!isLoginStart(choice)) throw new TypeError('Invalid login choice')
    background.setLoginStart(choice)
    return background.state()
  })
}
