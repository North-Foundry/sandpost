import assert from 'node:assert/strict'
import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'
import type { MenuItemConstructorOptions } from 'electron'
import { test } from 'vitest'
import configuration from '../electron-builder'
import { ApplicationMenu, helpPages, type ApplicationMenuHost } from '../src/main/menu'
import { menuLabels, resolveMenuLocale } from '../src/main/menu-labels'

/**
 * List every item of a menu, submenus included.
 */
function flatten(items: MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
  return items.flatMap((item) => [item, ...(Array.isArray(item.submenu) ? flatten(item.submenu) : [])])
}

/**
 * Build a menu over a host that records what it is asked.
 */
function setup(options: Partial<ApplicationMenuHost> = {}, locale = 'en-US') {
  const calls: unknown[][] = []
  let shown: MenuItemConstructorOptions[] = []
  const menu = new ApplicationMenu({
    platform: 'darwin',
    development: false,
    install: (template) => { shown = template },
    openWindow: () => calls.push(['open']),
    send: (command) => calls.push(['send', command]),
    openPage: (page) => calls.push(['page', page]),
    reload: () => calls.push(['reload']),
    copyDiagnostics: () => calls.push(['diagnostics']),
    showLogs: () => calls.push(['logs']),
    runsInBackground: () => false,
    quitCompletely: () => calls.push(['quit completely']),
    ...options,
  }, locale)

  /**
   * Find an item of the menu shown now by its identifier or role.
   */
  const item = (name: string) => flatten(shown).find((candidate) => candidate.id === name || candidate.role === name)

  /**
   * Choose an item as a click would.
   */
  const click = (name: string): void => { (item(name)!.click as () => void)() }
  return { menu, calls, item, click, titles: () => shown.map((entry) => entry.label) }
}

test('the menu follows the platform, and keeps developer tools out of releases', () => {
  const mac = setup()
  assert.deepEqual(mac.titles(), ['Sandpost', 'File', 'Edit', 'Go', 'Message', 'Window', 'Help'])
  for (const role of ['copy', 'paste', 'selectAll', 'about', 'quit']) assert.ok(mac.item(role), role)
  assert.equal(mac.item('toggleDevTools'), undefined)

  const windows = setup({ platform: 'win32', development: true })
  assert.deepEqual(windows.titles(), ['File', 'Edit', 'View', 'Go', 'Message', 'Help'])
  for (const name of ['about', 'quit', 'settings', 'toggleDevTools']) assert.ok(windows.item(name), name)
  assert.equal(windows.item('services'), undefined)
})

test('stopping the server has its own item only while quitting would leave it running', () => {
  let background = true
  const { menu, calls, item, click } = setup({ runsInBackground: () => background })
  click('quit-completely')
  assert.deepEqual(calls, [['quit completely']])

  background = false
  menu.refresh()
  assert.equal(item('quit-completely'), undefined)
  assert.equal(item('quit')?.role, 'quit')
})

test('the size of the interface and full screen are not in the menu, so they have no shortcuts', () => {
  for (const platform of ['darwin', 'win32'] as const) {
    const { item } = setup({ platform, development: true })
    for (const role of ['resetZoom', 'zoomIn', 'zoomOut', 'togglefullscreen']) assert.equal(item(role), undefined, role)
  }
})

test('reloading has no shortcut, and only development offers it', () => {
  assert.equal(setup().item('reload'), undefined)
  const { calls, item, click } = setup({ development: true })
  assert.equal(item('reload')?.role, undefined)
  assert.equal(item('reload')?.accelerator, undefined)
  click('reload')
  assert.deepEqual(calls, [['reload']])
})

test('shortcuts are unique', () => {
  const accelerators: string[] = []
  setup({ install: (template) => accelerators.push(...flatten(template).flatMap((item) => item.accelerator ? [String(item.accelerator)] : [])) })
  assert.ok(accelerators.length)
  assert.equal(new Set(accelerators).size, accelerators.length)
})

test('commands are enabled only while the interface offers them', () => {
  const { menu, calls, item, click } = setup()
  assert.equal(item('settings')?.enabled, false)
  menu.update({ locale: 'it', commands: ['settings', 'unknown', 'toString', 7] })
  assert.equal(item('settings')?.enabled, true)
  assert.equal(item('settings')?.label, 'Impostazioni…')
  assert.equal(item('go-users')?.enabled, false)
  click('settings')
  assert.deepEqual(calls, [['open'], ['send', 'settings']])
  assert.throws(() => menu.update(null), /Invalid menu state/)
  assert.throws(() => menu.update({ locale: 'it', commands: 'settings' }), /Invalid menu state/)
})

test('opposite commands share one place', () => {
  const { menu, item } = setup()
  assert.equal(item('message-mark-seen')?.enabled, false)
  menu.update({ locale: 'en', commands: ['message-mark-unseen', 'message-delete'] })
  assert.equal(item('message-mark-seen'), undefined)
  assert.equal(item('message-mark-unseen')?.enabled, true)
  assert.equal(item('message-trash'), undefined)
  assert.equal(item('message-delete')?.label, 'Delete Permanently…')
})

test('without a window, a command reopens it and waits until it is offered', () => {
  const { menu, calls, item, click } = setup()
  menu.update({ locale: 'en', commands: ['settings', 'message-trash'] })
  menu.windowClosed()
  assert.equal(item('message-trash')?.enabled, false)
  click('settings')
  menu.update({ locale: 'en', commands: [] })
  assert.deepEqual(calls, [['open']])
  menu.update({ locale: 'en', commands: ['settings'] })
  menu.update({ locale: 'en', commands: ['settings'] })
  assert.deepEqual(calls, [['open'], ['send', 'settings']])
})

test('help opens only fixed pages of the repository', () => {
  const { calls, click } = setup()
  for (const [page, address] of Object.entries(helpPages)) {
    assert.ok(address.startsWith('https://github.com/North-Foundry/sandpost'))
    click(`help-${page}`)
  }
  click('help-diagnostics')
  click('help-logs')
  assert.deepEqual(calls, [...Object.keys(helpPages).map((page) => ['page', page]), ['diagnostics'], ['logs']])
})

test('the menu speaks every language of the interface', () => {
  const directory = path.resolve(import.meta.dirname, '../../frontend/src/i18n')
  const languages = readdirSync(directory, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name)
  assert.deepEqual(Object.keys(menuLabels).sort(), languages.sort())
  assert.equal(resolveMenuLocale('it-IT'), 'it')
  assert.equal(resolveMenuLocale('pt-BR'), 'en')
  assert.equal(resolveMenuLocale('constructor'), 'en')
})

test('packages carry the icon the About panel reads', () => {
  for (const platform of [configuration.win, configuration.linux]) {
    const icon = platform.extraResources.find((resource) => resource.to === 'icon.png')
    assert.ok(icon && existsSync(path.resolve(import.meta.dirname, '..', icon.from)))
  }
})
