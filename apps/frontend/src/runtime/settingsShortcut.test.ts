import { describe, expect, it } from 'vitest'
import { isSettingsShortcut } from './settingsShortcut'

const press = { key: ',', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }

describe('settings shortcut', () => {
  /**
   * Command on macOS, Control elsewhere.
   */
  it('uses the platform modifier in the desktop app', () => {
    expect(isSettingsShortcut({ ...press, metaKey: true }, true, true)).toBe(true)
    expect(isSettingsShortcut({ ...press, ctrlKey: true }, true, true)).toBe(false)
    expect(isSettingsShortcut({ ...press, ctrlKey: true }, true, false)).toBe(true)
  })

  /**
   * Browsers keep the shortcut for their own settings.
   */
  it('ignores plain commas, other combinations and browsers', () => {
    expect(isSettingsShortcut(press, true, true)).toBe(false)
    expect(isSettingsShortcut({ ...press, metaKey: true, shiftKey: true }, true, true)).toBe(false)
    expect(isSettingsShortcut({ ...press, metaKey: true }, false, true)).toBe(false)
  })
})
