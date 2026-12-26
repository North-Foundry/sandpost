import { afterEach, describe, expect, it, vi } from 'vitest'
import { shouldPlaySplash, SPLASH_STORAGE_KEY } from './playSplash'

/**
 * Stand in for a visible window with these saved preferences.
 */
function openWindow(saved: Record<string, string> = {}, reducedMotion = false, sandpost: object | undefined = { firstWindow: true }): void {
  const session = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved[key] ?? null })
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
  })
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reducedMotion }), sandpost })
}

afterEach(() => vi.unstubAllGlobals())

describe('shouldPlaySplash', () => {
  it('plays once for each launch unless told otherwise', () => {
    openWindow()
    expect(shouldPlaySplash()).toBe(true)
    expect(shouldPlaySplash()).toBe(false)
  })

  it('stays out of windows opened after the first and of browsers', () => {
    openWindow({}, false, { firstWindow: false })
    expect(shouldPlaySplash()).toBe(false)
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }) })
    expect(shouldPlaySplash()).toBe(false)
  })

  it('follows the choice made in the settings', () => {
    openWindow({ [SPLASH_STORAGE_KEY]: 'false' })
    expect(shouldPlaySplash()).toBe(false)
    openWindow({ [SPLASH_STORAGE_KEY]: 'true' })
    expect(shouldPlaySplash()).toBe(true)
  })

  it('never plays with reduced motion', () => {
    openWindow({}, true)
    expect(shouldPlaySplash()).toBe(false)
  })
})
