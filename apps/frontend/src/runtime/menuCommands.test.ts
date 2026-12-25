import { effectScope, nextTick, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopMenuCommand } from '@/api/desktop'
import { i18n } from '@/i18n'
import { connectMenu, useMenuCommands, useMenuModal } from './menuCommands'

/**
 * Stand in for the preload's side of the menu.
 */
function createBridge() {
  let listener: ((command: DesktopMenuCommand) => void) | undefined
  return {
    update: vi.fn(async () => { }),
    subscribe: vi.fn((next: (command: DesktopMenuCommand) => void) => { listener = next; return () => { listener = undefined } }),

    /**
     * Choose a command in the native menu.
     */
    choose: (command: DesktopMenuCommand) => listener?.(command),
  }
}

describe('menu commands', () => {
  let scope = effectScope()
  beforeEach(() => { scope = effectScope(); i18n.global.locale.value = 'en' })
  afterEach(() => { scope.stop(); i18n.global.locale.value = 'en' })

  /**
   * The menu learns of commands as components and their conditions come and go.
   */
  it('reports what can run now, and in which language', async () => {
    const bridge = createBridge()
    const disconnect = connectMenu(bridge)
    expect(bridge.update).toHaveBeenLastCalledWith({ locale: 'en', commands: [] })

    const allowed = ref(false)
    const run = vi.fn()
    scope.run(() => useMenuCommands(() => ({ 'settings': run, 'go-users': allowed.value && run })))
    await nextTick()
    expect(bridge.update).toHaveBeenLastCalledWith({ locale: 'en', commands: ['settings'] })

    allowed.value = true
    i18n.global.locale.value = 'it'
    await nextTick()
    expect(bridge.update).toHaveBeenLastCalledWith({ locale: 'it', commands: ['go-users', 'settings'] })

    scope.stop()
    await nextTick()
    expect(bridge.update).toHaveBeenLastCalledWith({ locale: 'it', commands: [] })
    disconnect()
  })

  /**
   * A modal blocks the page, so the menu must not act behind it.
   */
  it('runs chosen commands, but none behind a modal', async () => {
    const bridge = createBridge()
    const disconnect = connectMenu(bridge)
    const modal = ref(false)
    const run = vi.fn()
    scope.run(() => { useMenuCommands(() => ({ 'settings': run })); useMenuModal(() => modal.value) })

    bridge.choose('settings')
    bridge.choose('search')
    expect(run).toHaveBeenCalledTimes(1)

    modal.value = true
    bridge.choose('settings')
    await nextTick()
    expect(run).toHaveBeenCalledTimes(1)
    expect(bridge.update).toHaveBeenLastCalledWith({ locale: 'en', commands: [] })
    disconnect()
  })

  /**
   * The web interface has no native menu.
   */
  it('does nothing in a browser', () => {
    expect(connectMenu(undefined)).not.toThrow()
  })
})
