import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { LOGIN_STARTS, type BackgroundState, type LoginStart } from '../../../frontend/src/api/desktop'
import type { PreferenceFile } from './preferences'

const LABEL = 'eu.northfoundry.sandpost.login'

/**
 * Tells the app that macOS opened it at login.
 */
export const LOGIN_ARGUMENT = '--opened-at-login'

/**
 * The agent of macOS that opens the app when the user logs in. Electron's own login items need an app
 * signed by an Apple developer: macOS refuses the others with "Operation not permitted".
 */
export class LoginItem {
  private readonly file: string

  constructor(home: string, private readonly bundle: string) {
    this.file = path.join(home, 'Library', 'LaunchAgents', `${LABEL}.plist`)
  }

  /**
   * Whether the app opens at login.
   */
  get enabled(): boolean {
    return existsSync(this.file)
  }

  /**
   * Add or remove the agent, which macOS reads at the next login.
   */
  set(enabled: boolean): void {
    if (!enabled) return rmSync(this.file, { force: true })
    mkdirSync(path.dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.partial`, agent(this.bundle))
    renameSync(`${this.file}.partial`, this.file)
  }

  /**
   * Follow the app after it was moved. While the app it opens is still there, another copy leaves it alone.
   */
  repair(): void {
    if (!this.enabled) return
    const opened = /<string>-a<\/string>\s*<string>(.*?)<\/string>/.exec(readFileSync(this.file, 'utf8'))?.[1]
    if (!opened || !existsSync(unescapeXml(opened))) this.set(true)
  }
}

/**
 * Describe the agent: it opens the app as the Finder would, so the Dock and the server treat it alike.
 */
function agent(bundle: string): string {
  const command = ['/usr/bin/open', '-a', bundle, '--args', LOGIN_ARGUMENT]
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>${LABEL}</string>
  <key>AssociatedBundleIdentifiers</key>
  <string>eu.northfoundry.sandpost</string>
  <key>ProgramArguments</key>
  <array>
${command.map((argument) => `    <string>${escapeXml(argument)}</string>`).join('\n')}
  </array>
  <key>LimitLoadToSessionType</key>
  <string>Aqua</string>
  <key>RunAtLoad</key>
  <true/>
</dict>
</plist>
`
}

/**
 * Write a path as XML text.
 */
function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

/**
 * Read back a path written by `escapeXml`.
 */
function unescapeXml(text: string): string {
  return text.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&')
}

/**
 * Report the background choices. Without a server that outlives the app there is nothing to start
 * alone, so the window opens.
 */
export function backgroundState(item: LoginItem, preferences: PreferenceFile): BackgroundState {
  const { keepRunning, windowAtLogin, welcomed } = preferences.current
  return {
    keepRunning,
    loginStart: !item.enabled ? 'off' : windowAtLogin || !keepRunning ? 'window' : 'background',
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
 * Save whether the app opens at login, and how.
 */
export function setLoginStart(item: LoginItem, preferences: PreferenceFile, choice: LoginStart): void {
  item.set(choice !== 'off')
  if (choice !== 'off') preferences.update({ windowAtLogin: choice === 'window' })
}
