type KeyModifiers = Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>

/**
 * Tell whether the computer is one of Apple's, whose shortcuts use Command where others use Control.
 */
export function usesCommandKey(): boolean {
  return typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
}

/**
 * Tell whether the platform's own shortcut key is held: Command on a Mac, Control elsewhere, never
 * either of the two. Control has other uses on a Mac, such as moving the caret and the context menu.
 */
export function holdsShortcutKey(event: Pick<KeyModifiers, 'metaKey' | 'ctrlKey'>): boolean {
  return usesCommandKey() ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
}

/**
 * Tell whether the event is the platform's shortcut for a letter, such as ⌘K or Ctrl+K.
 */
export function isShortcut(event: KeyModifiers & Pick<KeyboardEvent, 'key'>, letter: string): boolean {
  return holdsShortcutKey(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === letter
}

/**
 * Write a shortcut as the platform does: `⌘K` on a Mac, `Ctrl+K` elsewhere.
 */
export function shortcutLabel(key: string): string {
  return usesCommandKey() ? `⌘${key}` : `Ctrl+${key}`
}

/**
 * Tell whether keys pressed on the element write in it. It may belong to another document, such as
 * the email preview, so its class cannot be compared.
 */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null
  return Boolean(element?.isContentEditable) || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element?.tagName ?? '')
}

/**
 * Tell whether a dialog, menu or list of choices is open: the keys are for it, not for the page.
 */
export function isOverlayOpen(): boolean {
  return ['dialog', 'alertdialog', 'menu', 'listbox']
    .some((role) => document.querySelector(`[role="${role}"][data-state="open"]`) !== null)
}

/**
 * Hand the keys pressed inside a frame to the page around it, which does not receive them otherwise.
 * A key that the page uses loses its effect in the frame; the others keep it.
 */
export function passKeysToPage(event: KeyboardEvent, frame: HTMLIFrameElement): void {
  if (event.defaultPrevented || isTypingTarget(event.target)) return
  const { key, code, metaKey, ctrlKey, altKey, shiftKey, repeat } = event
  const unused = frame.dispatchEvent(new KeyboardEvent('keydown', {
    key, code, metaKey, ctrlKey, altKey, shiftKey, repeat, bubbles: true, cancelable: true
  }))
  if (!unused) event.preventDefault()
}

/**
 * Keep Control+B on a Mac away from the library's sidebar, which opens and closes with either key.
 * The browser still moves the caret with it. Remove once the library tells the platforms apart.
 */
export function reserveSidebarShortcut(event: KeyboardEvent): void {
  if (event.key.toLowerCase() === 'b' && (event.metaKey || event.ctrlKey) && !holdsShortcutKey(event)) event.stopPropagation()
}
