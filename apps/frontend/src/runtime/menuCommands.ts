import { computed, onScopeDispose, shallowReactive, watch } from 'vue'
import type { DesktopMenuCommand, DesktopMenuState, SandpostDesktopBridge } from '@/api/desktop'
import { i18n } from '@/i18n'

/**
 * What to do for each command, leaving out those that cannot run now.
 */
export type MenuCommandHandlers = Partial<Record<DesktopMenuCommand, (() => void) | false | null>>

const sources = shallowReactive(new Set<() => MenuCommandHandlers>())
const modals = shallowReactive(new Set<() => boolean>())

/**
 * The commands every mounted component offers, none while a modal covers the app.
 */
const handlers = computed(() => {
  const available = new Map<DesktopMenuCommand, () => void>()
  if ([...modals].some((open) => open())) return available

  for (const source of sources) {
    for (const [command, handler] of Object.entries(source())) {
      if (handler) available.set(command as DesktopMenuCommand, handler)
    }
  }
  return available
})

/**
 * Offer commands to the desktop app's native menu while the calling component is mounted. The menu
 * enables a command only while its handler is present, so state the same conditions as its button.
 */
export function useMenuCommands(source: () => MenuCommandHandlers): void {
  sources.add(source)
  onScopeDispose(() => { sources.delete(source) })
}

/**
 * Withhold every menu command while a modal is open, as it blocks the page behind it.
 */
export function useMenuModal(open: () => boolean): void {
  modals.add(open)
  onScopeDispose(() => { modals.delete(open) })
}

/**
 * Keep the native menu's language and commands current and run what the user picks there. Browsers
 * have no such menu. Returns how to stop.
 */
export function connectMenu(bridge: SandpostDesktopBridge['menu']): () => void {
  if (!bridge) return () => {}

  const unsubscribe = bridge.subscribe((command) => handlers.value.get(command)?.())
  const state = computed(() => JSON.stringify({ locale: i18n.global.locale.value, commands: [...handlers.value.keys()].sort() }))
  const stop = watch(state, (current) => {
    bridge.update(JSON.parse(current) as DesktopMenuState).catch((error: unknown) => console.error('Native menu not updated:', error))
  }, { immediate: true })

  return () => { stop(); unsubscribe() }
}
