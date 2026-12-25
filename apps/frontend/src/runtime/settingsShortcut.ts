/**
 * The desktop app's native menu opens the settings with the platform's usual shortcut. Browsers
 * reserve it for their own settings, so the web interface has none.
 */
const desktop = typeof window !== 'undefined' && window.sandpost !== undefined
const mac = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform)

export const settingsShortcutLabel = desktop ? (mac ? '⌘,' : 'Ctrl+,') : ''
