import { readFileSync, renameSync, writeFileSync } from 'node:fs'

/**
 * What the desktop app remembers for itself. The interface keeps its own preferences in its storage,
 * which this process cannot read before a window opens.
 */
export interface DesktopPreferences {
  /**
   * Whether the server goes on after the app quits.
   */
  keepRunning: boolean

  /**
   * Whether opening at login also opens the window; macOS keeps whether it opens at all.
   */
  windowAtLogin: boolean

  /**
   * Whether the user was told, when quitting, that the server goes on.
   */
  quitNoticeAnswered: boolean
}

const defaults: DesktopPreferences = { keepRunning: true, windowAtLogin: false, quitNoticeAnswered: false }

/**
 * Preferences saved in a file of the user data folder.
 */
export class PreferenceFile {
  private values: DesktopPreferences

  constructor(private readonly file: string) {
    this.values = { ...defaults, ...read(file) }
  }

  /**
   * The preferences as they are now.
   */
  get current(): Readonly<DesktopPreferences> {
    return this.values
  }

  /**
   * Save a change at once, replacing the file whole.
   */
  update(change: Partial<DesktopPreferences>): void {
    const values = { ...this.values, ...change }
    writeFileSync(`${this.file}.partial`, `${JSON.stringify(values, null, 2)}\n`)
    renameSync(`${this.file}.partial`, this.file)
    this.values = values
  }
}

/**
 * Read the saved values that have the expected type; a missing or damaged file has none.
 */
function read(file: string): Partial<DesktopPreferences> {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    return Object.fromEntries(Object.entries(defaults)
      .filter(([name, value]) => typeof saved[name] === typeof value)
      .map(([name]) => [name, saved[name]]))
  } catch { return {} }
}
