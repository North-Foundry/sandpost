import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test, vi } from 'vitest'

const sessions: any[] = []

/**
 * Electron's web contents, as far as the preview uses them; members tests set themselves stay untyped.
 */
class MockContents extends EventEmitter {
  [member: string]: any
  constructor(preferences = {}) { super(); this.preferences = preferences; this.destroyed = false; this.states = []; this.zoom = 1; this.open = false }
  isDestroyed() { return this.destroyed }
  getZoomFactor() { return this.zoom }
  setZoomFactor(zoom: any) { this.zoom = zoom }
  executeJavaScript(script: any) { (this.scripts ??= []).push(script); return this.executeJavaScriptResult ? this.executeJavaScriptResult(script) : Promise.resolve() }
  insertCSS(css: any) { this.css = css; return Promise.resolve('') }
  executeJavaScriptInIsolatedWorld(_world: any, [{ code }]: any) {
    (this.isolated ??= []).push(code)
    return code.includes('.next()') ? new Promise((resolve) => { this.scrollInside = resolve }) : Promise.resolve()
  }
  send(channel: any, state: any) { this.states.push(state); (this.sent ??= []).push([channel, state]) }
  setWindowOpenHandler(handler: any) { this.windowHandler = handler }
  loadURL(url: any) { this.url = url; return this.load ? this.load(url) : Promise.resolve() }
  setDevToolsWebContents(contents: any) { assert.equal(contents.url, undefined); this.devToolsWebContents = contents }
  openDevTools(options: any) { assert.equal(options.mode, 'detach'); this.open = true }
  closeDevTools() { if (this.open) { this.open = false; this.emit('devtools-closed') } }
  close() { this.destroyed = true; this.emit('destroyed') }
  destroy() { this.close() }
}

/**
 * A native child view that remembers its bounds and visibility.
 */
class MockView {
  [member: string]: any
  constructor({ webPreferences }: any) { this.webContents = new MockContents(webPreferences); this.bounds = { x: 0, y: 0, width: 0, height: 0 } }
  setVisible(visible: any) { this.visible = visible }
  setBackgroundColor(color: any) { this.backgroundColor = color }
  setBounds(bounds: any) { this.bounds = bounds }
  getBounds() { return this.bounds }
}

/**
 * The DevTools window, which remembers its bounds and whether it was shown.
 */
const windows: MockWindow[] = []
class MockWindow extends EventEmitter {
  [member: string]: any
  constructor({ width, height, show, backgroundColor }: any) {
    super()
    Object.assign(this, { bounds: { x: 5, y: 6, width, height }, visible: show, backgroundColor, destroyed: false, minimized: false, shown: 0 })
    this.contentView = { addChildView: (view: any) => { this.view = view }, removeChildView: () => { this.emptied = true } }
    windows.push(this)
  }
  get webContents() { return this.view.webContents }
  getContentBounds() { return this.bounds }
  isMinimized() { return this.minimized }
  restore() { this.minimized = false }
  show() { this.visible = true; this.shown++ }
  setBackgroundColor(color: any) { this.backgroundColor = color }
  getNormalBounds() { return this.bounds }
  isDestroyed() { return this.destroyed }
  close() { this.emit('close', {}); this.destroy() }
  destroy() { if (!this.destroyed) { this.destroyed = true; this.emit('closed') } }
}

/**
 * Supply Electron sessions and native children without launching Chromium for boundary tests.
 */
function createSession() {
  const isolated: any = new EventEmitter()
  isolated.webRequest = { onBeforeRequest: (listener: any) => { isolated.request = listener } }
  isolated.protocol = { handle: (_scheme: any, handler: any) => { isolated.serve = handler }, unhandle: () => {} }
  isolated.setPermissionRequestHandler = (handler: any) => { isolated.permission = handler }
  isolated.setPermissionCheckHandler = (handler: any) => { isolated.permissionCheck = handler }
  sessions.push(isolated)
  return isolated
}
const cursor = { x: 0, y: 0 }
vi.doMock('electron', () => ({
  BaseWindow: MockWindow,
  screen: { getCursorScreenPoint: () => ({ ...cursor }) },
  session: { fromPartition: createSession },
  WebContentsView: MockView,
}))
const {
  EmailPreview, registerEmailPreviewIpc: registerTypedIpc, validatePreviewInput, isLayoutInput, isInspectInput, isReleaseInput,
  isLinkPopoverInput, renderLinkPopover,
} = await import('../src/main/email-preview')

/*
 * The preview is given stand-ins that implement only what each test calls.
 */
const registerEmailPreviewIpc = registerTypedIpc as unknown as (...values: unknown[]) => void

/**
 * Create an owned window with observable child bounds and window events.
 */
function createWindow() {
  const window: any = new EventEmitter()
  window.webContents = new MockContents()
  window.contentView = { children: [], addChildView(view: any) { this.children.push(view) }, removeChildView(view: any) { this.children = this.children.filter((child: any) => child !== view) } }
  window.getContentBounds = () => ({ width: 1000, height: 800 })
  window.isMinimized = () => false
  return window
}

/**
 * A promise settled from outside.
 */
function deferred() {
  let resolve = (): void => {}
  const promise = new Promise<void>((done) => { resolve = done })
  return { promise, resolve }
}

test('preview payload validation rejects malformed primitives and oversized HTML', () => {
  for (const input of [null, [], 'html', {}, { id: 3, html: '' }, { id: '', html: '' }, { id: 'm', html: 2 }]) {
    assert.throws(() => validatePreviewInput(input), TypeError)
  }
  assert.throws(() => validatePreviewInput({ id: 'm', html: 'x'.repeat(16 * 1024 * 1024 + 1) }), TypeError)
  assert.doesNotThrow(() => validatePreviewInput({ id: 'm', html: '<html></html>' }))
})

test('preview IPC rejects foreign renderers, child frames, and missing owned windows', async () => {
  const handlers = new Map()
  const host = {}; const frame = {}
  const calls: any[] = []
  let preview: Record<string, unknown> | undefined = Object.fromEntries(['show', 'layout', 'inspect', 'release'].map((operation) => [operation, (input: any) => calls.push([operation, input])]))
  registerEmailPreviewIpc({ handle: (channel: any, handler: any) => handlers.set(channel, handler) }, () => preview, (sender: any, senderFrame: any) => sender === host && senderFrame === frame)
  for (const handler of handlers.values()) {
    assert.throws(() => handler({ sender: {}, senderFrame: frame }, {}), /Untrusted/)
    assert.throws(() => handler({ sender: host, senderFrame: {} }, {}), /Untrusted/)
  }
  handlers.get('sandpost:preview:inspect')({ sender: host, senderFrame: frame }, { id: 'm', open: true })
  assert.deepEqual(calls, [['inspect', { id: 'm', open: true }]])
  preview = undefined
  assert.throws(() => handlers.get('sandpost:preview:show')({ sender: host, senderFrame: frame }, {}), /Untrusted/)
})

test('the panel scrolls the native email, and scrolling inside it moves the panel', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'long', html: '<p>long</p>' })
  await new Promise(setImmediate)
  const contents = window.contentView.children[0].webContents
  controller.layout({ id: 'long', theme: 'light', offset: 120, devtools: null, preview: { x: 0, y: 50.5, width: 200, height: 300 } })
  assert.equal(contents.isolated.at(-1), 'sandpostScroll.place(120.5)')
  contents.scrollInside(80)
  await new Promise(setImmediate)
  assert.deepEqual(window.webContents.sent.at(-1), ['sandpost:preview:scroll', { id: 'long', distance: 80 }])

  const obsolete = contents.scrollInside
  await controller.show({ id: 'next', html: '<p>next</p>' })
  await new Promise(setImmediate)
  const sent = window.webContents.sent.length
  obsolete(40)
  await new Promise(setImmediate)
  assert.equal(window.webContents.sent.length, sent)
})

test('native lifecycle retains only the email target, handles close, clipping, zoom and window teardown', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  window.webContents.emit('did-start-navigation', {}, 'sandpost://app/', false, true)
  await controller.show({ id: 'first', html: '<p>actual email</p>' })
  const preview = window.contentView.children[0]
  assert.equal(preview.webContents.preferences.preload, undefined)
  assert.deepEqual(Object.fromEntries(['nodeIntegration', 'contextIsolation', 'sandbox', 'webSecurity'].map((key) => [key, preview.webContents.preferences[key]])), { nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true })
  window.webContents.zoom = 2
  const layout = { id: 'first', theme: 'light', offset: 0, devtools: null, preview: { x: 10.2, y: 15.2, width: 200.5, height: 150.5 } }
  controller.layout(layout)
  assert.deepEqual(preview.bounds, { x: 21, y: 31, width: 400, height: 300 })
  const statesBeforeResize = window.webContents.states.length
  window.emit('resize')
  assert.equal(preview.visible, true)
  assert.equal(window.webContents.states.length, statesBeforeResize + 1)
  window.emit('minimize')
  assert.equal(preview.visible, false)
  window.emit('restore')
  assert.deepEqual(window.webContents.states.at(-1), { id: 'first', open: false, ready: false })
  controller.layout(layout)
  assert.equal(preview.visible, true)
  controller.inspect({ id: 'first', open: true, placement: 'window' })
  const tools = windows.at(-1)!
  assert.equal(preview.webContents.devToolsWebContents, tools.webContents)
  assert.equal(window.webContents.devToolsWebContents, undefined)
  assert.equal(tools.visible, false)
  assert.deepEqual(window.webContents.states.at(-1), { id: 'first', open: true, ready: false })
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(tools.visible, true)
  assert.deepEqual(window.webContents.states.at(-1), { id: 'first', open: true, ready: true })
  assert.equal(window.contentView.children.length, 1)
  tools.bounds = { x: 40, y: 50, width: 700, height: 500 }
  tools.close()
  await new Promise(setImmediate)
  assert.equal(tools.webContents.isDestroyed(), true)
  assert.equal(preview.webContents.isDestroyed(), false)
  assert.deepEqual(window.webContents.states.at(-1), { id: 'first', open: false, ready: false })
  controller.inspect({ id: 'first', open: true, placement: 'window' })
  const reopenedTools = windows.at(-1)!
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(reopenedTools.visible, true)
  assert.deepEqual([reopenedTools.bounds.width, reopenedTools.bounds.height], [700, 500])
  await controller.show({ id: 'second', html: '<p>second</p>' })
  assert.equal(window.contentView.children[0], preview)
  controller.release('first')
  assert.equal(preview.webContents.isDestroyed(), false)
  controller.layout({ id: 'second', theme: 'light', offset: 0, devtools: null, preview: null })
  assert.equal(preview.visible, false)
  window.emit('closed')
  await new Promise(setImmediate)
  assert.equal(preview.webContents.isDestroyed(), true)
  assert.equal(reopenedTools.isDestroyed(), true)
  assert.equal(window.contentView.children.length, 0)
  assert.equal(window.listenerCount('resize'), 0)
})

test('open DevTools move between the app and their window without restarting, and their window can be recalled', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'dock', html: '<p>email</p>' })
  const preview = window.contentView.children[0]
  const layout = { id: 'dock', theme: 'light', offset: 0, preview: null, devtools: { x: 10, y: 500, width: 600, height: 200 } }
  const created = windows.length
  controller.layout(layout)
  controller.inspect({ id: 'dock', open: true, placement: 'docked' })
  const tools = window.contentView.children[1]
  assert.equal(windows.length, created)
  assert.equal(tools.visible, false)
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(tools.visible, true)
  assert.deepEqual(tools.bounds, { x: 10, y: 500, width: 600, height: 200 })
  controller.layout({ ...layout, devtools: null })
  assert.equal(tools.visible, false)

  controller.inspect({ id: 'dock', open: true, placement: 'window' })
  const devtoolsWindow = windows.at(-1)!
  assert.equal(devtoolsWindow.view, tools)
  assert.equal(tools.visible, true)
  assert.deepEqual(tools.bounds, { x: 0, y: 0, width: devtoolsWindow.bounds.width, height: devtoolsWindow.bounds.height })
  assert.equal(window.contentView.children.includes(tools), false)
  controller.layout(layout)
  assert.equal(tools.bounds.x, 0)
  devtoolsWindow.minimized = true
  controller.reveal('obsolete')
  assert.equal(devtoolsWindow.shown, 1)
  controller.reveal('dock')
  assert.deepEqual([devtoolsWindow.minimized, devtoolsWindow.shown], [false, 2])

  controller.inspect({ id: 'dock', open: true, placement: 'docked' })
  assert.equal(devtoolsWindow.isDestroyed(), true)
  assert.equal(tools.webContents.isDestroyed(), false)
  assert.equal(window.contentView.children.at(-1), tools)
  assert.equal(tools.visible, true)
  assert.deepEqual(window.webContents.states.at(-1), { id: 'dock', open: true, ready: true })
  window.emit('minimize')
  assert.equal(tools.visible, false)
  controller.inspect({ id: 'dock', open: false, placement: 'docked' })
  assert.equal(tools.webContents.isDestroyed(), true)
  assert.equal(window.contentView.children.length, 1)
  window.emit('closed')
})

test('session policy enforces sandbox headers and rejects app, file, remote, blob, and data document requests', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'm', html: '<meta http-equiv="Content-Security-Policy" content="script-src *">' })
  const preview = window.contentView.children[0]
  const isolated = preview.webContents.preferences.session
  const response = await isolated.serve({ url: preview.webContents.url, method: 'GET' })
  assert.match(response.headers.get('Content-Security-Policy'), /script-src 'none'/)
  assert.match(response.headers.get('Content-Security-Policy'), /; sandbox$/)
  for (const url of ['sandpost://app/', 'https://example.test/', 'file:///etc/passwd', 'blob:test', 'data:text/html,<script>']) {
    isolated.request({ url, method: 'GET', resourceType: 'mainFrame' }, ({ cancel }: { cancel: boolean }) => assert.equal(cancel, true))
  }
  isolated.request({ url: preview.webContents.url, method: 'GET', resourceType: 'mainFrame' }, ({ cancel }: { cancel: boolean }) => assert.equal(cancel, false))
  isolated.request({ url: 'data:image/png;base64,AA==', method: 'GET', resourceType: 'image' }, ({ cancel }: { cancel: boolean }) => assert.equal(cancel, false))
  assert.equal(isolated.permissionCheck(), false)
  assert.deepEqual(preview.webContents.windowHandler(), { action: 'deny' })
  for (const eventName of ['will-navigate', 'will-frame-navigate', 'will-redirect']) {
    let prevented = false
    preview.webContents.emit(eventName, { preventDefault: () => { prevented = true } }, 'https://example.test/')
    assert.equal(prevented, true, `${eventName} must block email navigation`)
  }
  window.emit('closed')
})

test('DevTools uses the latest app theme when ready, updates live, and reapplies it on reopening', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'theme', html: '<p>email</p>' })
  const preview = window.contentView.children[0]
  const layout = { id: 'theme', preview: null, offset: 0, devtools: null, theme: 'dark' }
  controller.layout(layout)
  controller.inspect({ id: 'theme', open: true, placement: 'window' })
  const contents = windows.at(-1)!.webContents
  assert.equal(contents.scripts, undefined)
  controller.layout({ ...layout, theme: 'light' })
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.match(contents.scripts.find((script: any) => script.includes('ui-theme')), /setting\.set\("default"\)/)
  controller.layout(layout)
  assert.match(contents.scripts.at(-1), /setting\.set\("dark"\)/)
  const updates = contents.scripts.length
  controller.layout(layout)
  controller.layout({ ...layout, id: 'obsolete', theme: 'light' })
  assert.equal(contents.scripts.length, updates)
  controller.inspect({ id: 'theme', open: false, placement: 'window' })
  controller.layout({ ...layout, theme: 'light' })
  controller.inspect({ id: 'theme', open: true, placement: 'window' })
  preview.webContents.emit('devtools-opened')
  const reopened = windows.at(-1)!.webContents
  await new Promise(setImmediate)
  assert.equal(reopened.scripts.length, 1)
  assert.match(reopened.scripts[0], /setting\.set\("default"\)/)
  window.emit('closed')
})

test('DevTools stays hidden until the latest theme finishes applying', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'warmup', html: '<p>email</p>' })
  const preview = window.contentView.children[0]
  controller.layout({ id: 'warmup', theme: 'dark', offset: 0, devtools: null, preview: null })
  controller.inspect({ id: 'warmup', open: true, placement: 'window' })
  const tools = windows.at(-1)!
  const contents = tools.webContents
  const scripts: any[] = []
  contents.executeJavaScriptResult = () => {
    const wait = deferred()
    scripts.push(wait)
    return wait.promise
  }

  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(scripts.length, 1)
  assert.match(contents.scripts[0], /setting\.set\("dark"\)/)
  controller.layout({ id: 'warmup', theme: 'light', offset: 0, devtools: null, preview: null })
  assert.equal(scripts.length, 2)
  assert.match(contents.scripts[1], /setting\.set\("default"\)/)
  assert.equal(tools.backgroundColor, '#ffffff')
  assert.equal(tools.visible, false)

  scripts[0].resolve()
  await new Promise(setImmediate)
  assert.equal(tools.visible, false)
  scripts[1].resolve()
  await new Promise(setImmediate)
  assert.equal(tools.visible, true)
  window.emit('closed')
})

test('a DevTools theme that cannot be applied leaves the inspector open', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'unknown', html: '<p>email</p>' })
  const preview = window.contentView.children[0]
  controller.layout({ id: 'unknown', theme: 'light', offset: 0, devtools: null, preview: null })
  controller.inspect({ id: 'unknown', open: true, placement: 'window' })
  const tools = windows.at(-1)!
  tools.webContents.executeJavaScriptResult = async () => 'Error: No setting registered: ui-theme'
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(tools.visible, true)
  assert.deepEqual(window.webContents.states.at(-1), { id: 'unknown', open: true, ready: true })
  assert.match(warn.mock.calls[0]![0] as string, /theme not applied/)
  warn.mockRestore()
  window.emit('closed')
})

test('closing DevTools during pending preference initialization cannot affect its replacement', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'reopen', html: '<p>email</p>' })
  const preview = window.contentView.children[0]
  const layout = { id: 'reopen', theme: 'dark', offset: 0, devtools: null, preview: null }
  controller.layout(layout)
  controller.inspect({ id: 'reopen', open: true, placement: 'window' })
  const oldView = windows.at(-1)!
  const oldContents = oldView.webContents
  const oldInitialization = deferred()
  oldContents.executeJavaScriptResult = () => oldInitialization.promise
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(oldContents.scripts.length, 1)
  assert.equal(oldView.visible, false)

  controller.inspect({ id: 'reopen', open: false, placement: 'window' })
  assert.equal(oldContents.isDestroyed(), true)
  controller.inspect({ id: 'reopen', open: true, placement: 'window' })
  const newView = windows.at(-1)!
  preview.webContents.emit('devtools-opened')
  await new Promise(setImmediate)
  assert.equal(newView.visible, true)

  oldInitialization.resolve()
  await new Promise(setImmediate)
  controller.layout(layout)
  assert.equal(oldContents.scripts.length, 1)
  assert.equal(oldView.visible, false)
  assert.equal(newView.visible, true)
  window.emit('closed')
})

test('rapid message switches ignore obsolete load failures and unexpected destruction releases the email and its DevTools', async () => {
  const window = createWindow()
  const controller = new EmailPreview(window)
  await controller.show({ id: 'initial', html: '<p>initial</p>' })
  const preview = window.contentView.children[0]
  let rejectOld = (_error: Error): void => {}
  preview.webContents.load = () => new Promise<void>((_resolve, reject) => { rejectOld = reject })
  const obsolete = controller.show({ id: 'old', html: '<p>old</p>' })
  preview.webContents.load = () => Promise.resolve()
  await controller.show({ id: 'new', html: '<p>new</p>' })
  rejectOld(new Error('cancelled navigation'))
  await obsolete
  controller.inspect({ id: 'old', open: true, placement: 'window' })
  assert.equal(window.contentView.children.length, 1)
  controller.inspect({ id: 'new', open: true, placement: 'window' })
  preview.webContents.close()
  await new Promise(setImmediate)
  assert.equal(window.contentView.children.length, 0)
  assert.equal(windows.at(-1)!.isDestroyed(), true)
  assert.match(window.webContents.states.at(-1).error, /destroyed unexpectedly/)
  window.emit('closed')
})

test('layout and inspect validation require bounded typed fields', () => {
  assert.equal(isLayoutInput({ id: 'm', theme: 'light', offset: 0, devtools: null, preview: { x: 0, y: 0, width: 20, height: 10 } }), true)
  for (const offset of [undefined, -1, Number.NaN, '1']) assert.equal(isLayoutInput({ id: 'm', theme: 'light', offset, devtools: null, preview: null }), false)
  assert.equal(isLayoutInput({ id: 'm', theme: 'light', offset: 0, devtools: null, preview: { x: Infinity, y: 0, width: 20, height: 10 } }), false)
  assert.equal(isLayoutInput({ id: 'm', theme: 'light', offset: 0, devtools: null, preview: { x: 0, y: 0, width: 100001, height: 10 } }), false)
  assert.equal(isLayoutInput({ id: 'm', theme: 'light', offset: 0, devtools: null, preview: 'hidden' }), false)
  for (const theme of [undefined, null, 'systemPreferred', 'default', {}, 1]) {
    assert.equal(isLayoutInput({ id: 'm', preview: null, offset: 0, devtools: null, theme }), false)
  }
  assert.equal(isLayoutInput({ id: 'm', preview: null, offset: 0, devtools: null, theme: 'dark' }), true)
  assert.equal(isInspectInput({ id: 'm', open: true, placement: 'docked' }), true)
  assert.equal(isInspectInput({ id: 'm', open: true, placement: 'left' }), false)
  assert.equal(isInspectInput({ id: 'm', open: 'true', placement: 'docked' }), false)
  assert.equal(isInspectInput({ id: 'm'.repeat(201), open: false, placement: 'docked' }), false)
  assert.equal(isReleaseInput(undefined), true)
  assert.equal(isReleaseInput({ id: 'm' }), true)
  assert.equal(isReleaseInput('m'), true)
  for (const malformed of [null, 1, true, {}, { id: '' }, { id: 'm', extra: true }]) {
    assert.equal(isReleaseInput(malformed), false)
  }
})

test('native link targets reach the renderer and its popover stays beside the pointer inside the preview', async () => {
  const window = createWindow()
  window.getContentBounds = () => ({ x: 100, y: 50, width: 1000, height: 800 })
  const controller = new EmailPreview(window)
  await controller.show({ id: 'links', html: '<a href="https://example.test/">Example</a>' })
  const preview = window.contentView.children[0]
  controller.layout({ id: 'links', theme: 'dark', offset: 0, devtools: null, preview: { x: 10, y: 20, width: 600, height: 400 } })

  preview.webContents.emit('update-target-url', {}, 'https://example.test/')
  preview.webContents.emit('update-target-url', {}, '')
  assert.deepEqual(window.webContents.sent.slice(-2), [
    ['sandpost:preview:link', { id: 'links', url: 'https://example.test/' }],
    ['sandpost:preview:link', { id: 'links', url: null }],
  ])

  const popover = { tone: 'destructive', title: 'Broken <link>', status: 'HTTP 404 — Not Found', explanation: 'The destination returned an HTTP error.', destination: null, checked: 'Checked now' }
  cursor.x = 100 + 50; cursor.y = 50 + 60
  await controller.popover({ id: 'links', popover })
  const view = window.contentView.children.at(-1)
  assert.notEqual(view, preview)
  assert.equal(view.backgroundColor, '#00000000')
  assert.equal(view.webContents.preferences.sandbox, true)
  assert.match(view.webContents.url, /^data:text\/html;charset=utf-8,/)
  const html = decodeURIComponent(view.webContents.url.slice('data:text/html;charset=utf-8,'.length))
  assert.match(html, /Broken &lt;link&gt;/)
  assert.doesNotMatch(html, /<link>/)
  assert.match(html, /oklch\(0\.205 0 0\)/)
  assert.deepEqual(view.bounds, { x: 62, y: 78, width: 300, height: 140 })
  assert.equal(view.visible, true)

  view.webContents.executeJavaScriptResult = async () => [288, 108]
  cursor.x = 100 + 590; cursor.y = 50 + 400
  await controller.popover({ id: 'links', popover })
  assert.deepEqual(view.bounds, { x: 310, y: 268, width: 300, height: 120 })

  cursor.x = 0; cursor.y = 0
  await controller.popover({ id: 'links', popover })
  assert.deepEqual(view.bounds, { x: 18, y: 292, width: 300, height: 120 })

  controller.layout({ id: 'links', theme: 'dark', offset: 0, devtools: null, preview: { x: 10, y: 30, width: 600, height: 400 } })
  assert.equal(view.visible, false)
  await controller.popover({ id: 'links', popover })
  assert.equal(view.visible, true)
  await controller.popover({ id: 'links', popover: null })
  assert.equal(view.visible, false)
  await controller.popover({ id: 'other', popover })
  assert.equal(view.visible, false)

  let release = (): void => {}
  view.webContents.load = () => new Promise<void>((resolve) => { release = resolve })
  const stale = controller.popover({ id: 'links', popover })
  await controller.popover({ id: 'links', popover: null })
  release()
  await stale
  assert.equal(view.visible, false)

  window.emit('closed')
  await new Promise(setImmediate)
  assert.equal(view.webContents.isDestroyed(), true)
})

test('link popover commands accept only bounded plain-text descriptions', () => {
  const popover = { tone: 'success' as const, title: 'Healthy link', status: 'HTTP 200 — OK', explanation: 'Fine.', destination: null, checked: 'Checked now' }
  assert.equal(isLinkPopoverInput({ id: 'm', popover }), true)
  assert.equal(isLinkPopoverInput({ id: 'm', popover: null }), true)
  for (const input of [
    null, {}, { id: '', popover: null }, { id: 'm' },
    { id: 'm', popover: { ...popover, tone: 'red' } },
    { id: 'm', popover: { ...popover, title: 1 } },
    { id: 'm', popover: { ...popover, explanation: 'x'.repeat(501) } },
    { id: 'm', popover: { ...popover, destination: 7 } },
  ]) assert.equal(isLinkPopoverInput(input), false)
  assert.match(renderLinkPopover({ ...popover, destination: 'Redirected once to "https://x.test/?a=1&b=2"' }, 'light'), /&quot;https:\/\/x\.test\/\?a=1&amp;b=2&quot;/)
})
