import { createRequire } from 'node:module'
import path from 'node:path'
import { readFile, stat } from 'node:fs/promises'
import { app, BrowserWindow, clipboard, crashReporter, dialog, ipcMain, Menu, nativeImage, nativeTheme, powerMonitor, protocol, session, shell } from 'electron'
import { contentType, isPermissionGranted, resolveAsset, resolveDevelopmentUrl } from './security'
import { registerDesktopIpc } from './ipc'
import { ApplicationMenu, helpPages } from './menu'
import { menuLabels, resolveMenuLocale, type MenuLabels } from './menu-labels'
import { runDesktopSmoke } from './smoke'
import { EmailPreview, registerEmailPreviewIpc } from './email-preview'
import { runEmailPreviewSmoke } from './preview-smoke'
import { backgroundState, LOGIN_ARGUMENT, LoginItem, setLoginStart } from './login-item'
import { PreferenceFile } from './preferences'
import { connectServer, startServerProcess, type RemoteRuntime } from './server-connection'
import { COVER_COLOR } from '../../../frontend/src/features/splash/cover'
import { serverSocketPath } from '../server/protocol'
import type { NativeAddon, NativeRuntime } from '../server/native'
import { log } from '../logging/app-log'
import { deleteOldDumps, recordCrash } from '../logging/crash'

/**
 * Short commit this build comes from, written in by Vite.
 */
declare const __SANDPOST_COMMIT__: string

protocol.registerSchemesAsPrivileged([
  { scheme: 'sandpost', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'sandpost-email', privileges: { standard: true, secure: true } },
])
app.setName('Sandpost')
// Windows shows notifications only for an identity it knows: the installed shortcut's, which is `appId` in
// electron-builder.ts, or this executable during development.
if (process.platform === 'win32') app.setAppUserModelId(app.isPackaged ? 'eu.northfoundry.sandpost' : process.execPath)
const smoke = process.env.SANDPOST_DESKTOP_ELECTRON_SMOKE === '1'
if (smoke && process.env.SANDPOST_DESKTOP_SMOKE_DATA_DIR) {
  app.setPath('userData', path.resolve(process.env.SANDPOST_DESKTOP_SMOKE_DATA_DIR))
}

/**
 * Where the runtime keeps logs unless configured otherwise: the place to write when it never started.
 */
const defaultLogDirectory = path.join(process.env.SANDPOST_DATA_DIRECTORY?.trim() || app.getPath('userData'), 'logs')

// Dumps of crashes below JavaScript stay on this computer. The server process is covered too.
crashReporter.start({ uploadToServer: false })
process.on('uncaughtException', (error) => {
  log.fatal('main', 'The app failed unexpectedly', error, defaultLogDirectory)
  rememberCrash('uncaught-error', error.message)
  fail(error)
})
process.on('unhandledRejection', (error) => log.error('main', 'A failure was not handled', error))
const developmentUrl = resolveDevelopmentUrl(app.isPackaged, process.env.SANDPOST_DESKTOP_DEV_URL)
const desktopRoot = path.resolve(import.meta.dirname, '..')
const resourceRoot = app.isPackaged ? process.resourcesPath : desktopRoot
const frontendRoot = app.isPackaged ? path.join(resourceRoot, 'frontend') : path.resolve(desktopRoot, '../frontend/dist')
const loadNative = createRequire(import.meta.url)
const subscribers = new Map<Electron.WebContents, number>()
const contentPolicy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; frame-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"

/**
 * Only the packaged macOS app leaves its server running: there the Dock shows it and can stop it.
 * During development every start must run the code just built.
 */
const backgroundSupported = process.platform === 'darwin' && app.isPackaged && !smoke
const preferences = new PreferenceFile(path.join(app.getPath('userData'), 'desktop.json'))
const loginItem = new LoginItem(app.getPath('home'), path.resolve(app.getPath('exe'), '../../..'))
let runtime: NativeRuntime | undefined

/**
 * The same runtime, when it lives in the server process.
 */
let server: RemoteRuntime | undefined
let startingRuntime: Promise<NativeRuntime> | undefined
let window: BrowserWindow | undefined
let emailPreview: EmailPreview | undefined
let menu: ApplicationMenu | undefined
let opening: Promise<void> | undefined
let firstWindow = true
let eventLoop: Promise<void> | undefined
let quitting = false
let stoppingServer = false
let exitCode = 0

/**
 * macOS draws the traffic lights over the renderer header; other platforms keep the native frame.
 */
const titleBar = process.platform === 'darwin' ? 'inset' : 'native'
const rememberedSessionCookieName = 'sandpost-session'

/**
 * Persist a native session token in Electron's persistent, HTTP-only cookie jar.
 */
async function writeRememberedSession(running: NativeRuntime, token: string | null): Promise<void> {
  const url = `http://${running.httpAddress}`
  if (token === null) {
    await session.defaultSession.cookies.remove(url, rememberedSessionCookieName)
  } else {
    await session.defaultSession.cookies.set({
      url, name: rememberedSessionCookieName, value: token, httpOnly: true,
      sameSite: 'strict', expirationDate: Date.now() / 1000 + 400 * 24 * 60 * 60,
    })
  }
  await session.defaultSession.cookies.flushStore()
}

/**
 * Persist only the native login and logout operations, retaining their original receiver.
 */
function persistentRuntime(running: NativeRuntime): NativeRuntime {
  const login = running.login.bind(running)
  const logout = running.logout.bind(running)
  running.login = async (input) => {
    const credentials = input as { rememberMe?: boolean }
    const user = await login({ ...credentials, rememberMe: credentials.rememberMe ?? true })
    await writeRememberedSession(running, await running.rememberedSessionToken())
    return user
  }
  running.logout = async () => {
    try { await logout() } finally { await writeRememberedSession(running, null) }
  }
  return running
}

/**
 * Center the 14 px traffic lights in the 48 px shell header, which grows with the interface.
 */
function trafficLightPosition(zoom: number): Electron.Point {
  return { x: 18, y: Math.round((48 * zoom - 14) / 2) }
}

/**
 * Window chrome options matching `titleBar`.
 */
function windowChrome(): Electron.BrowserWindowConstructorOptions {
  if (titleBar !== 'inset') return {}
  return { titleBarStyle: 'hidden', trafficLightPosition: trafficLightPosition(1) }
}

/**
 * Size the interface, keeping the window controls, which the system draws, in the middle of its header.
 */
function zoomWindow(factor: number): void {
  if (!window) return
  window.webContents.setZoomFactor(factor)
  if (titleBar === 'inset') window.setWindowButtonPosition(trafficLightPosition(factor))
}

/**
 * Give the unpackaged app its own Dock icon: it runs inside Electron's bundle, which has another one.
 */
function showDevelopmentDockIcon(): void {
  if (app.isPackaged || smoke || !app.dock) return
  const icon = nativeImage.createFromPath(path.resolve(desktopRoot, '../../assets/brand/sandpost-dock-512.png'))
  if (!icon.isEmpty()) app.dock.setIcon(icon)
}

/**
 * Describe the app in the native About panel; macOS shows the commit beside the version and takes the
 * icon from the app itself.
 */
function describeApplication(labels: MenuLabels): void {
  app.setAboutPanelOptions({
    applicationName: 'Sandpost',
    applicationVersion: app.getVersion(),
    version: __SANDPOST_COMMIT__,
    copyright: '© 2026 North Foundry',
    credits: `${labels.description}\n${labels.license}`,
    authors: ['North Foundry'],
    website: helpPages.repository,
    iconPath: app.isPackaged
      ? path.join(process.resourcesPath, 'icon.png')
      : path.resolve(desktopRoot, '../../assets/brand/sandpost-dock-512.png'),
  })
}

/**
 * List the versions a problem report needs, with nothing about the user, their mail or their files.
 */
function diagnostics(): string {
  return [
    `Sandpost ${app.getVersion()}${__SANDPOST_COMMIT__ && ` (${__SANDPOST_COMMIT__})`}`,
    `Electron ${process.versions.electron}`,
    `Chromium ${process.versions.chrome}`,
    `${process.platform} ${process.getSystemVersion()} ${process.arch}`,
  ].join('\n')
}

/**
 * Whether quitting leaves the server running.
 */
function runsInBackground(): boolean {
  return backgroundSupported && preferences.current.keepRunning
}

/**
 * Save whether the server outlives the app, and tell it.
 */
function setKeepRunning(enabled: boolean): void {
  if (!backgroundSupported) return
  preferences.update({ keepRunning: enabled })
  server?.keepRunning(enabled)
  menu?.refresh()
}

/**
 * Whether macOS opened the app at login and the user wants only the server.
 */
function startsOnlyServer(): boolean {
  return backgroundSupported && process.argv.includes(LOGIN_ARGUMENT)
    && backgroundState(loginItem, preferences).loginStart === 'background'
}

/**
 * Start the Rust runtime. On macOS it lives in a process of its own, which may already be running;
 * elsewhere it is part of this one and ends with it.
 */
async function startRuntime(): Promise<NativeRuntime> {
  const addonPath = path.join(resourceRoot, 'native', `${process.platform}-${process.arch}`, 'sandpost.node')
  // Browsers that open the HTTP address get the same files as the window, once they are built.
  const servedFrontend = resolveAsset(frontendRoot, '/index.html') ? frontendRoot : undefined
  if (process.platform !== 'darwin') {
    return (loadNative(addonPath) as NativeAddon).NativeRuntime.start(servedFrontend)
  }
  const build = [app.getVersion(), __SANDPOST_COMMIT__, addonPath, (await stat(addonPath)).mtimeMs].join(' ')
  const socketPath = serverSocketPath(app.getPath('userData'))
  server = await connectServer({
    socketPath,
    build,
    start: () => startServerProcess(path.join(import.meta.dirname, 'server.js'), [socketPath, addonPath, servedFrontend ?? '', build, defaultLogDirectory]),
  })
  server.keepRunning(runsInBackground())
  return server
}

/**
 * Create the native menu, whose commands the interface carries out.
 */
function createMenu(): ApplicationMenu {
  return new ApplicationMenu({
    platform: process.platform,
    development: !app.isPackaged,
    install: (template, labels) => {
      Menu.setApplicationMenu(Menu.buildFromTemplate(template))
      describeApplication(labels)
    },
    openWindow: () => { void openWindow().catch(fail) },
    send: (command) => {
      if (!window) return
      // The email preview is a view of its own and may hold the focus the command needs.
      window.webContents.focus()
      window.webContents.send('sandpost:menu:command', command)
    },
    openPage: (page) => { void shell.openExternal(helpPages[page]).catch((error: unknown) => log.error('main', 'Page not opened', error)) },
    reload: () => window?.webContents.reload(),
    showLogs: () => { void showLogs() },
    copyDiagnostics: () => clipboard.writeText(diagnostics()),
    runsInBackground,
    quitCompletely: () => {
      stoppingServer = true
      app.quit()
    },
  }, app.getLocale())
}

/**
 * Only the owned window's main frame may invoke the application bridge.
 */
function trustedFrame(sender: Electron.WebContents, frame: Electron.WebFrameMain | null): boolean {
  if (!window || window.isDestroyed() || sender.isDestroyed() || sender !== window.webContents || !frame || frame !== sender.mainFrame) return false
  return trustedLocation(frame.url)
}

/**
 * Match the local app origin or the explicitly validated Vite origin.
 */
function trustedLocation(location: string): boolean {
  try {
    const url = new URL(location)
    return developmentUrl ? url.origin === new URL(developmentUrl).origin : url.protocol === 'sandpost:' && url.host === 'app'
  } catch { return false }
}

/**
 * Serve only contained frontend assets, with a SPA fallback and restrictive policy.
 */
async function serveFrontend(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.host !== 'app' || !['GET', 'HEAD'].includes(request.method)) return new Response(null, { status: 404 })
  const asset = resolveAsset(frontendRoot, url.pathname)
  if (!asset) return new Response(null, { status: 404 })
  try {
    const body = await readFile(asset)
    return new Response(request.method === 'HEAD' ? null : new Uint8Array(body), {
      headers: { 'Content-Type': contentType(asset), 'Content-Security-Policy': contentPolicy },
    })
  } catch { return new Response(null, { status: 404 }) }
}

/**
 * Surface operational failures, preserving a failing exit status for scripts and CI.
 */
function fail(error: unknown): void {
  exitCode = 1
  if (log.location === undefined) log.open(defaultLogDirectory)
  log.error('main', 'Sandpost desktop failed', error)
  if (!smoke) showFailure(error instanceof Error ? error.message : String(error))
  app.quit()
}

/**
 * Explain a failure and offer the logs: with no window, their page cannot be reached.
 */
function showFailure(message: string): void {
  if (!app.isReady() || log.location === null) {
    dialog.showErrorBox('Sandpost', message)
    return
  }
  const labels = menuLabels[resolveMenuLocale(app.getLocale())]
  const choice = dialog.showMessageBoxSync({
    type: 'error', title: 'Sandpost', message, detail: labels.logsWarning,
    buttons: [labels.closeWindow, labels.showLogs], defaultId: 0, cancelId: 0,
  })
  if (choice === 1) void showLogs()
}

/**
 * Open the folder of the log files.
 */
async function showLogs(): Promise<void> {
  const problem = await shell.openPath(log.location ?? defaultLogDirectory)
  if (problem) log.warn('main', 'log folder not opened', { problem })
}

/**
 * Remember a crash of the app for its next start, unless logs are off.
 */
function rememberCrash(kind: 'uncaught-error' | 'window-crash', message: string): void {
  if (log.location !== null) recordCrash(log.location ?? defaultLogDirectory, kind, message, app.getVersion())
}

/**
 * The color behind the page in the current appearance.
 */
function themeBackground(): string {
  return nativeTheme.shouldUseDarkColors ? '#0a0d11' : '#eef1f5'
}

/**
 * Serialize window creation and retain a single Rust runtime across macOS activation.
 */
async function openWindow(): Promise<void> {
  if (quitting || !runtime) return
  if (opening) return opening
  if (window) {
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    return
  }
  opening = (async () => {
    if (smoke) console.log('[desktop-smoke] creating hidden Electron window')
    const created = new BrowserWindow({
      show: !smoke, width: 1380, height: 880, minWidth: 760, minHeight: 560,
      ...windowChrome(),
      // Shown until the page paints: the blue the opening animation starts from, only in the first window.
      backgroundColor: firstWindow ? COVER_COLOR : themeBackground(),
      webPreferences: {
        preload: path.join(import.meta.dirname, 'preload.cjs'), contextIsolation: true,
        sandbox: true, nodeIntegration: false, webSecurity: true,
        additionalArguments: [`--sandpost-title-bar=${titleBar}`, ...(firstWindow ? ['--sandpost-first-window'] : [])],
      },
    })
    const webContents = created.webContents
    window = created
    log.info('main', 'window opened', { first: firstWindow })
    firstWindow = false
    webContents.on('render-process-gone', (_event, details) => {
      log.error('main', 'The window stopped working', undefined, { reason: details.reason, code: details.exitCode })
      if (details.reason !== 'clean-exit' && details.reason !== 'killed') rememberCrash('window-crash', details.reason)
    })
    webContents.on('unresponsive', () => log.warn('main', 'window not responding'))
    webContents.on('responsive', () => log.info('main', 'window responding again'))
    emailPreview = new EmailPreview(created)
    created.on('closed', () => {
      log.info('main', 'window closed')
      if (window === created) { window = undefined; emailPreview = undefined; menu?.windowClosed() }
    })
    webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    webContents.on('will-navigate', (event, target) => { if (!trustedLocation(target)) event.preventDefault() })
    webContents.on('will-redirect', (event, target) => { if (!trustedLocation(target)) event.preventDefault() })
    webContents.on('will-attach-webview', (event) => event.preventDefault())
    webContents.on('did-start-navigation', (_event, _url, inPlace, isMainFrame) => {
      if (isMainFrame && !inPlace) subscribers.delete(webContents)
    })
    webContents.on('destroyed', () => subscribers.delete(webContents))
    if (smoke) console.log('[desktop-smoke] loading renderer URL')
    await created.loadURL(developmentUrl ?? 'sandpost://app/')
    created.setBackgroundColor(themeBackground())
    if (smoke) {
      console.log('[desktop-smoke] renderer URL loaded; starting smoke sequence')
      if (process.env.SANDPOST_DESKTOP_PREVIEW_SMOKE === '1') await runEmailPreviewSmoke(created, runtime!, developmentUrl)
      else await runDesktopSmoke(created, runtime!, developmentUrl)
      console.log('[desktop-smoke] smoke sequence returned; requesting app shutdown')
      app.quit()
    }
  })()
  try { await opening } finally { opening = undefined }
}

/**
 * Await committed application notifications, with no polling or renderer HTTP requests.
 */
async function forwardEvents(running: NativeRuntime): Promise<void> {
  while (!quitting) {
    const event = await running.nextEvent()
    if (!event) return
    for (const subscriber of subscribers.keys()) {
      if (subscriber.isDestroyed()) { subscribers.delete(subscriber); continue }
      try {
        if (!await running.session()) throw new Error('Authentication required')
        if (subscribers.has(subscriber) && !subscriber.isDestroyed()) subscriber.send('sandpost:event', event)
      } catch {
        subscribers.delete(subscriber)
        if (!subscriber.isDestroyed()) subscriber.send('sandpost:event', { type: 'disconnected' })
      }
    }
  }
}

/**
 * Cancel event delivery, then leave the server running or await the shared bounded Rust shutdown.
 */
async function shutdown(): Promise<void> {
  const running = runtime ?? await startingRuntime
  if (!running) return
  running.cancelEvents()
  const leaveRunning = server && runsInBackground() && !stoppingServer && exitCode === 0
  try { await (leaveRunning ? server!.disconnect() : running.shutdown()) } finally {
    await eventLoop?.catch(() => {})
    runtime = undefined
  }
}

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => { void openWindow().catch(fail) })
  app.on('activate', () => { void openWindow().catch(fail) })
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
  app.on('before-quit', (event) => {
    // Asked again while shutting down, as when the last window closes: only `app.exit` ends the process.
    event.preventDefault()
    if (quitting) return
    quitting = true
    void shutdown().catch((error: unknown) => { exitCode = 1; log.error('main', 'Sandpost shutdown failed', error) })
      .then(() => {
        log.info('main', 'app stopped', { code: exitCode })
        return log.close()
      })
      .finally(() => app.exit(exitCode))
  })
  process.once('SIGINT', () => app.quit())
  process.once('SIGTERM', () => app.quit())
  app.on('child-process-gone', (_event, details) => {
    log.warn('main', 'a system process of the app ended', { type: details.type, reason: details.reason, code: details.exitCode, name: details.name })
  })
  void app.whenReady().then(async () => {
    if (quitting) return
    log.info('main', 'app starting', {
      version: app.getVersion(), commit: __SANDPOST_COMMIT__, electron: process.versions.electron, chromium: process.versions.chrome,
      system: `${process.platform} ${process.getSystemVersion()}`, architecture: process.arch, packaged: app.isPackaged,
    })
    powerMonitor.on('suspend', () => log.info('main', 'computer going to sleep'))
    powerMonitor.on('resume', () => log.info('main', 'computer awake'))
    void deleteOldDumps(app.getPath('crashDumps'))
    if (backgroundSupported) {
      try { loginItem.repair() } catch (error) { log.error('main', 'Login item not repaired', error) }
    }
    const onlyServer = startsOnlyServer()
    showDevelopmentDockIcon()
    menu = createMenu()
    if (smoke) console.log('[desktop-smoke] app ready; preparing runtime')
    if (!developmentUrl && !resolveAsset(frontendRoot, '/index.html')) throw new Error('Build the shared frontend before starting desktop')
    protocol.handle('sandpost', serveFrontend)
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback, details) => {
      callback(isPermissionGranted(permission, details.requestingUrl, developmentUrl))
    })
    session.defaultSession.setPermissionCheckHandler((_contents, permission, requestingOrigin) => {
      return isPermissionGranted(permission, requestingOrigin, developmentUrl)
    })
    session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
      const url = new URL(details.url)
      const allowed = ['sandpost:', 'data:', 'blob:', 'about:'].includes(url.protocol)
        || Boolean(developmentUrl && (url.origin === new URL(developmentUrl).origin || url.origin === new URL(developmentUrl).origin.replace('http:', 'ws:')))
      callback({ cancel: !allowed })
    })
    if (developmentUrl) {
      session.defaultSession.webRequest.onHeadersReceived({ urls: [`${new URL(developmentUrl).origin}/*`] }, (details, callback) => {
        callback({ responseHeaders: { ...details.responseHeaders,
          'Content-Security-Policy': [contentPolicy.replace("connect-src 'self'", `connect-src 'self' ${new URL(developmentUrl).origin.replace('http:', 'ws:')}`)],
        } })
      })
    }
    startingRuntime = startRuntime()
    const running = await startingRuntime
    log.open(running.logDirectory, running.logLevel)
    log.info('main', 'runtime connected', { http: running.httpAddress, smtp: running.smtpAddress, separate: server !== undefined })
    runtime = persistentRuntime(running)
    if (!smoke) {
      const rememberedCookie = await session.defaultSession.cookies.get({
        url: `http://${running.httpAddress}`, name: rememberedSessionCookieName,
      })
      if (rememberedCookie[0]) {
        const restored = await running.restoreSession(rememberedCookie[0].value)
        await writeRememberedSession(running, restored === null ? null : rememberedCookie[0].value)
      }
    }
    if (smoke) console.log('[desktop-smoke] native runtime ready; registering IPC and opening window')
    if (quitting) { await shutdown(); return }
    if (onlyServer) { app.quit(); return }
    registerDesktopIpc(ipcMain, () => runtime, trustedFrame, subscribers, (text: string) => clipboard.writeText(text), (state) => menu?.update(state), openWindow, zoomWindow, {
      state: () => backgroundSupported ? backgroundState(loginItem, preferences) : null,
      setKeepRunning,
      setLoginStart: (choice) => { if (backgroundSupported) setLoginStart(loginItem, preferences, choice) },
      welcomed: () => preferences.update({ welcomed: true }),
    }, async (folder) => {
      const problem = await shell.openPath(folder)
      if (problem) throw new Error(problem)
    }, (address) => shell.openExternal(address))
    registerEmailPreviewIpc(ipcMain, () => emailPreview, trustedFrame)
    eventLoop = forwardEvents(running)
    void Promise.race([eventLoop, running.wait()]).then(() => {
      if (!quitting) fail(new Error('Sandpost listener stopped unexpectedly'))
    }, (error: unknown) => { if (!quitting) fail(error) })
    await openWindow()
  }).catch(fail)
}
