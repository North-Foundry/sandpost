import type { MenuItemConstructorOptions } from 'electron'
import type { DesktopMenuCommand } from '../../../frontend/src/api/desktop'
import { menuLabels, resolveMenuLocale, type MenuLabels, type MenuLocale } from './menu-labels'

/**
 * Every command the menu can ask of the interface, and whether it still makes sense with no window
 * open: those reopen it on macOS, while the others need something on screen.
 */
const commandsWithoutWindow: Record<DesktopMenuCommand, boolean> = {
  'settings': true,
  'search': true,
  'new-smart-folder': true,
  'new-address-inbox': true,
  'new-folder': true,
  'new-persona': true,
  'go-inbox': true,
  'go-trash': true,
  'go-imap': true,
  'go-access-tokens': true,
  'go-users': true,
  'go-scopes': true,
  'go-smtp-access': true,
  'go-smtp-outbound': true,
  'message-mark-seen': false,
  'message-mark-unseen': false,
  'message-flag': false,
  'message-unflag': false,
  'message-check-links': false,
  'message-download': false,
  'message-move-inbox': false,
  'message-trash': false,
  'message-delete': false,
}

const repository = 'https://github.com/North-Foundry/sandpost'

/**
 * The only pages the menu opens in the browser.
 */
export const helpPages = {
  repository,
  releases: `${repository}/releases`,
  issues: `${repository}/issues`,
  license: `${repository}/blob/main/LICENSE`,
} as const

export type HelpPage = keyof typeof helpPages

/**
 * What the menu needs from the process that owns the window.
 */
export interface ApplicationMenuHost {
  platform: NodeJS.Platform
  development: boolean

  /**
   * Show a new menu, and the About panel texts in the same language.
   */
  install(template: MenuItemConstructorOptions[], labels: MenuLabels): void

  /**
   * Bring the window to the front, creating it when it is closed.
   */
  openWindow(): void

  /**
   * Hand a command to the interface.
   */
  send(command: DesktopMenuCommand): void
  openPage(page: HelpPage): void

  /**
   * Load the interface again, during development.
   */
  reload(): void
  copyDiagnostics(): void

  /**
   * Whether the server goes on after the app quits.
   */
  runsInBackground(): boolean

  /**
   * Quit, as the user asked from the menu.
   */
  quit(): void

  /**
   * Quit and stop the server too.
   */
  quitCompletely(): void
}

/**
 * The native menu. The interface reports its language and the commands it can run now, so roles,
 * selection and open dialogs are decided there only.
 */
export class ApplicationMenu {
  private commands = new Set<DesktopMenuCommand>()
  private locale: MenuLocale
  private reported = false
  private pending: DesktopMenuCommand | undefined

  /**
   * Show the menu at once, in the system's language and without the interface's commands.
   */
  constructor(private readonly host: ApplicationMenuHost, systemLocale: string) {
    this.locale = resolveMenuLocale(systemLocale)
    this.install()
  }

  /**
   * Follow the interface's state, then run a command that was waiting for its window.
   */
  update(state: unknown): void {
    const { locale, commands } = (state ?? {}) as { locale?: unknown; commands?: unknown }
    if (typeof locale !== 'string' || !Array.isArray(commands)) throw new TypeError('Invalid menu state')
    this.locale = resolveMenuLocale(locale)
    this.commands = new Set(commands.filter((command): command is DesktopMenuCommand => (
      typeof command === 'string' && Object.hasOwn(commandsWithoutWindow, command)
    )))
    this.reported = true
    this.install()
    if (this.pending && this.commands.has(this.pending)) {
      const command = this.pending
      this.pending = undefined
      this.host.send(command)
    }
  }

  /**
   * The language of the menu, for the dialogs of this process.
   */
  get language(): MenuLocale {
    return this.locale
  }

  /**
   * Show the menu again after a setting it depends on has changed.
   */
  refresh(): void {
    this.install()
  }

  /**
   * Keep only the commands that can reopen the window.
   */
  windowClosed(): void {
    this.reported = false
    this.pending = undefined
    this.commands = new Set([...this.commands].filter((command) => commandsWithoutWindow[command]))
    this.install()
  }

  /**
   * Run a command now, or as soon as a reopened window offers it.
   */
  private run(command: DesktopMenuCommand): void {
    if (!this.reported) this.pending = command
    this.host.openWindow()
    if (this.reported && this.commands.has(command)) this.host.send(command)
  }

  /**
   * Rebuild the native menu from the current state.
   */
  private install(): void {
    const labels = menuLabels[this.locale]
    this.host.install(this.template(labels), labels)
  }

  /**
   * An item the interface runs, disabled while it does not offer it.
   */
  private command(command: DesktopMenuCommand, label: string, accelerator?: string): MenuItemConstructorOptions {
    return {
      id: command, label, accelerator, enabled: this.commands.has(command),

      /**
       * Ask the interface to act.
       */
      click: () => this.run(command),
    }
  }

  /**
   * One place for two opposite commands: the one on offer, or the first when neither is.
   */
  private either(first: [DesktopMenuCommand, string], second: [DesktopMenuCommand, string], accelerator?: string): MenuItemConstructorOptions {
    const [command, label] = this.commands.has(second[0]) ? second : first
    return this.command(command, label, accelerator)
  }

  /**
   * An item that opens a fixed page in the browser.
   */
  private page(page: HelpPage, label: string): MenuItemConstructorOptions {
    return {
      id: `help-${page}`, label,

      /**
       * Leave the app for the browser.
       */
      click: () => this.host.openPage(page),
    }
  }

  /**
   * Lay out the menu the way each platform expects it.
   */
  private template(labels: MenuLabels): MenuItemConstructorOptions[] {
    const mac = this.host.platform === 'darwin'
    const separator: MenuItemConstructorOptions = { type: 'separator' }
    const about: MenuItemConstructorOptions = { role: 'about', label: labels.about }
    const settings = this.command('settings', labels.settings, 'CmdOrCtrl+,')
    // While the server outlives the app, the first quit from the menu explains it. Other ways to quit, such as
    // logging out, must not wait for an answer.
    const quit: MenuItemConstructorOptions = this.host.runsInBackground() ? {
      id: 'quit', label: labels.quit, accelerator: 'Cmd+Q',

      /**
       * Quit, or explain first.
       */
      click: () => this.host.quit(),
    } : { role: 'quit', label: labels.quit }

    return [
      ...(mac ? [{
        label: 'Sandpost',
        submenu: [
          about, separator, settings, separator,
          { role: 'services', label: labels.services }, separator,
          { role: 'hide', label: labels.hide },
          { role: 'hideOthers', label: labels.hideOthers },
          { role: 'unhide', label: labels.showAll }, separator,
          quit,
          ...(this.host.runsInBackground() ? [{
            id: 'quit-completely', label: labels.quitCompletely, accelerator: 'Alt+Cmd+Q',

            /**
             * Leave nothing running.
             */
            click: () => this.host.quitCompletely(),
          } satisfies MenuItemConstructorOptions] : []),
        ],
      } satisfies MenuItemConstructorOptions] : []),
      {
        label: labels.file,
        submenu: [
          {
            label: labels.newItem,
            submenu: [
              this.command('new-smart-folder', labels.smartFolder),
              this.command('new-address-inbox', labels.addressInbox),
              this.command('new-folder', labels.folder, 'CmdOrCtrl+Shift+N'),
              this.command('new-persona', labels.persona),
            ],
          },
          separator,
          ...(mac ? [] : [settings, separator]),
          { role: 'close', label: labels.closeWindow },
          ...(mac ? [] : [quit]),
        ],
      },
      {
        label: labels.edit,
        submenu: [
          { role: 'undo', label: labels.undo },
          { role: 'redo', label: labels.redo }, separator,
          { role: 'cut', label: labels.cut },
          { role: 'copy', label: labels.copy },
          { role: 'paste', label: labels.paste },
          { role: 'pasteAndMatchStyle', label: labels.pasteAndMatchStyle },
          { role: 'selectAll', label: labels.selectAll }, separator,
          this.command('search', labels.search, 'CmdOrCtrl+K'),
        ],
      },
      // The size of the interface is in the settings, so users have nothing to do here.
      ...(this.host.development ? [{
        label: labels.view,
        submenu: [
          {
            id: 'reload', label: labels.reload,

            /**
             * Reload without the `reload` role, which would bring its CmdOrCtrl+R shortcut along.
             */
            click: () => this.host.reload(),
          },
          { role: 'toggleDevTools', label: labels.developerTools },
        ],
      } satisfies MenuItemConstructorOptions] : []),
      {
        label: labels.go,
        submenu: [
          this.command('go-inbox', labels.inbox, 'CmdOrCtrl+1'),
          this.command('go-trash', labels.trash, 'CmdOrCtrl+2'), separator,
          this.command('go-users', labels.users),
          this.command('go-scopes', labels.scopes),
          this.command('go-smtp-access', 'SMTP'),
          this.command('go-smtp-outbound', 'SMTP Outbound'),
          this.command('go-imap', 'IMAP'),
          this.command('go-access-tokens', 'MCP'),
        ],
      },
      {
        label: labels.message,
        submenu: [
          this.either(['message-mark-seen', labels.markSeen], ['message-mark-unseen', labels.markUnseen], 'CmdOrCtrl+Shift+U'),
          this.either(['message-flag', labels.flag], ['message-unflag', labels.unflag], 'CmdOrCtrl+Shift+L'), separator,
          this.command('message-check-links', labels.checkLinks),
          this.command('message-download', labels.download, 'CmdOrCtrl+Shift+S'), separator,
          this.command('message-move-inbox', labels.moveToInbox),
          // No shortcut: the list already has Delete, and the same keys edit text in a field.
          this.either(['message-trash', labels.moveToTrash], ['message-delete', labels.deletePermanently]),
        ],
      },
      ...(mac ? [{
        role: 'window', label: labels.window,
        submenu: [
          { role: 'minimize', label: labels.minimize },
          { role: 'zoom', label: labels.zoomWindow }, separator,
          { role: 'front', label: labels.bringAllToFront },
        ],
      } satisfies MenuItemConstructorOptions] : []),
      {
        role: 'help', label: labels.help,
        submenu: [
          this.page('repository', labels.repository),
          this.page('releases', labels.releases),
          this.page('issues', labels.reportProblem),
          this.page('license', labels.license), separator,
          {
            id: 'help-diagnostics', label: labels.copyDiagnostics,

            /**
             * Copy what a problem report needs.
             */
            click: () => this.host.copyDiagnostics(),
          },
          ...(mac ? [] : [separator, about]),
        ],
      },
    ]
  }
}
