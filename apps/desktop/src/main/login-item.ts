import type { App } from 'electron'
import type { OpenAtLogin } from '../../../frontend/src/api/desktop'

type LoginItemApp = Pick<App, 'getLoginItemSettings' | 'setLoginItemSettings'>

/**
 * Read from macOS whether the app opens at login. The user can change it in System Settings at any
 * time, so nothing is saved here.
 */
export function openAtLogin(app: LoginItemApp): OpenAtLogin {
  const { status } = app.getLoginItemSettings()
  if (status === 'enabled') return 'on'
  return status === 'requires-approval' ? 'needs-approval' : 'off'
}

/**
 * Add the app to the login items, or remove it, only when that changes something.
 */
export function setOpenAtLogin(app: LoginItemApp, enabled: boolean): void {
  if (enabled !== (openAtLogin(app) !== 'off')) app.setLoginItemSettings({ openAtLogin: enabled })
}
