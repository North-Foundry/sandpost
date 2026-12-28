import { afterEach, describe, expect, it, vi } from 'vitest'
import { holdsShortcutKey, isOverlayOpen, isShortcut, isTypingTarget, passKeysToPage, reserveSidebarShortcut, shortcutLabel } from './shortcuts'

const none = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false }
const command = { ...none, metaKey: true }
const control = { ...none, ctrlKey: true }

/**
 * A keydown event for the test environment, which has events but no keyboard.
 */
class KeyEvent extends Event {
  readonly key: string

  constructor(type: string, init: KeyboardEventInit) {
    super(type, init)
    this.key = init.key ?? ''
  }
}

afterEach(() => vi.unstubAllGlobals())

describe('platform shortcut key', () => {
  it('is only Command on a Mac', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' })
    expect(isShortcut({ ...command, key: 'k' }, 'k')).toBe(true)
    expect(isShortcut({ ...control, key: 'k' }, 'k')).toBe(false)
    expect(holdsShortcutKey({ ...command, ctrlKey: true })).toBe(false)
    expect(shortcutLabel('K')).toBe('⌘K')
  })

  it.each(['Win32', 'Linux x86_64'])('is only Control on %s', (platform) => {
    vi.stubGlobal('navigator', { platform })
    expect(isShortcut({ ...control, key: 'K' }, 'k')).toBe(true)
    expect(isShortcut({ ...command, key: 'k' }, 'k')).toBe(false)
    expect(isShortcut({ ...control, altKey: true, key: 'k' }, 'k')).toBe(false)
    expect(shortcutLabel('K')).toBe('Ctrl+K')
  })

  it('keeps the other key away from the sidebar', () => {
    vi.stubGlobal('navigator', { platform: 'MacIntel' })
    const stopPropagation = vi.fn()
    reserveSidebarShortcut({ ...command, key: 'b', stopPropagation } as unknown as KeyboardEvent)
    reserveSidebarShortcut({ ...control, key: 'k', stopPropagation } as unknown as KeyboardEvent)
    expect(stopPropagation).not.toHaveBeenCalled()
    reserveSidebarShortcut({ ...control, key: 'b', stopPropagation } as unknown as KeyboardEvent)
    expect(stopPropagation).toHaveBeenCalledOnce()
  })
})

describe('keys of the page', () => {
  it('are left to fields and open overlays', () => {
    const querySelector = vi.fn((): object | null => null)
    vi.stubGlobal('document', { querySelector })
    expect(isTypingTarget({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true)
    expect(isTypingTarget({ tagName: 'BUTTON' } as unknown as EventTarget)).toBe(false)
    expect(isTypingTarget(null)).toBe(false)
    expect(isOverlayOpen()).toBe(false)
    querySelector.mockReturnValue({})
    expect(isOverlayOpen()).toBe(true)
  })

  it('arrive from inside a frame, which keeps those the page does not use', () => {
    vi.stubGlobal('KeyboardEvent', KeyEvent)
    const frame = new EventTarget() as HTMLIFrameElement
    const received: string[] = []
    frame.addEventListener('keydown', (event) => {
      received.push((event as KeyEvent).key)
      if ((event as KeyEvent).key === 'j') event.preventDefault()
    })

    /**
     * Press a key on an element of the email and report whether the email keeps its effect.
     */
    const press = (key: string, tagName = 'BODY'): boolean => {
      const element = Object.assign(new EventTarget(), { tagName })
      element.addEventListener('keydown', (event) => passKeysToPage(event as KeyboardEvent, frame))
      return element.dispatchEvent(new KeyEvent('keydown', { key, cancelable: true }))
    }
    expect(press('j')).toBe(false)
    expect(press('ArrowDown')).toBe(true)
    expect(press('j', 'INPUT')).toBe(true)
    expect(received).toEqual(['j', 'ArrowDown'])
  })
})
