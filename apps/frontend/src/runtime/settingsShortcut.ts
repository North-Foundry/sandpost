/**
 * The desktop app opens its settings with the platform's usual shortcut. Browsers reserve it for
 * their own settings, so the web interface has none.
 */
const desktop = typeof window !== 'undefined' && window.sandpost !== undefined
const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

export const settingsShortcutLabel = desktop ? (mac ? '⌘,' : 'Ctrl+,') : ''

/**
 * Tell whether a key press asks the desktop app for its settings.
 */
export function isSettingsShortcut(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>, onDesktop = desktop, onMac = mac): boolean {
  const modifier = onMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  return onDesktop && modifier && event.key === ',' && !event.altKey && !event.shiftKey
}
