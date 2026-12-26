import type { App } from 'electron'
import { LOGIN_STARTS, type BackgroundState, type LoginStart } from '../../../frontend/src/api/desktop'
import type { PreferenceFile } from './preferences'

type LoginItemApp = Pick<App, 'getLoginItemSettings' | 'setLoginItemSettings'>

/**
 * Report the background choices. macOS keeps whether the app opens at login, because the user can also
 * change it in System Settings; only how it opens is saved here. Without a server that outlives the app
 * there is nothing to start alone, so the window opens.
 */
export function backgroundState(app: LoginItemApp, preferences: PreferenceFile): BackgroundState {
  const { keepRunning, windowAtLogin, welcomed } = preferences.current
  const { status } = app.getLoginItemSettings()
  const registered = status === 'enabled' || status === 'requires-approval'
  return {
    keepRunning,
    loginStart: !registered ? 'off' : windowAtLogin || !keepRunning ? 'window' : 'background',
    loginNeedsApproval: status === 'requires-approval',
    welcomed,
  }
}

/**
 * Tell a choice about login from any other value.
 */
export function isLoginStart(value: unknown): value is LoginStart {
  return LOGIN_STARTS.some((choice) => choice === value)
}

/**
 * Save how the app opens at login, changing the login items of macOS only when needed.
 */
export function setLoginStart(app: LoginItemApp, preferences: PreferenceFile, choice: LoginStart): void {
  if (choice !== 'off') preferences.update({ windowAtLogin: choice === 'window' })
  const registered = backgroundState(app, preferences).loginStart !== 'off'
  if (registered !== (choice !== 'off')) app.setLoginItemSettings({ openAtLogin: choice !== 'off' })
}
