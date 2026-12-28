import { randomUUID } from 'node:crypto'
import { BaseWindow, screen, type BrowserWindow, session, WebContentsView, type Session } from 'electron'
import { followEmailScroll, placeEmail } from './email-scroll'

const PREVIEW_POLICY = "default-src 'none'; script-src 'none'; connect-src 'none'; img-src data:; style-src 'unsafe-inline'; font-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none'"
const PREVIEW_CSP = `${PREVIEW_POLICY}; sandbox`
const MAX_HTML_BYTES = 16 * 1024 * 1024
const MAX_RECTANGLE_VALUE = 100_000
const MAX_EMAIL_OFFSET = 100_000_000
const PREVIEW_SCHEME = 'sandpost-email'

type Rectangle = { x: number; y: number; width: number; height: number }
type PreviewInput = { id: string; html: string }
type LayoutInput = { id: string; preview: Rectangle | null; offset: number; devtools: Rectangle | null; theme: 'light' | 'dark' }
type InspectorPlacement = 'docked' | 'window'
type InspectInput = { id: string; open: boolean; placement: InspectorPlacement }
type LinkPopoverTone = 'success' | 'destructive' | 'warning' | 'muted'
type LinkPopoverContent = { tone: LinkPopoverTone; title: string; status: string; explanation: string; destination: string | null; checked: string }
type LinkPopoverInput = { id: string; popover: LinkPopoverContent | null }

const LINK_POPOVER_TONES = new Set<LinkPopoverTone>(['success', 'destructive', 'warning', 'muted'])
/**
 * Transparent space around the popover card, in CSS pixels, so its rounded shadow is not clipped.
 */
const LINK_POPOVER_MARGIN = 6
/**
 * Offset of the popover from the pointer, in DIPs, so it never sits under the cursor.
 */
const LINK_POPOVER_OFFSET = { x: 12, y: 18 }

/**
 * Allow only the owned app's trusted main frame to control the native email target.
 */
export function registerEmailPreviewIpc(
  ipcMain: Electron.IpcMain,
  currentPreview: () => EmailPreview | undefined,
  trustedFrame: (sender: Electron.WebContents, frame: Electron.WebFrameMain | null) => boolean,
): void {
  for (const operation of ['show', 'layout', 'inspect', 'reveal', 'release', 'popover'] as const) {
    ipcMain.handle(`sandpost:preview:${operation}`, (event, input: unknown) => {
      const preview = currentPreview()
      if (!trustedFrame(event.sender, event.senderFrame) || !preview) throw new Error('Untrusted email preview request')
      return preview[operation](input)
    })
  }
}

type ActivePreview = {
  id: string
  generation: number
  preview: WebContentsView
  previewContents: Electron.WebContents
  devtools?: WebContentsView
  /** The inspector's own window; without one its view is docked in the app's. */
  devtoolsWindow?: BaseWindow
  devtoolsContents?: Electron.WebContents
  devtoolsReady?: boolean
  devtoolsInitialized?: boolean
  devtoolsTheme?: 'light' | 'dark'
  devtoolsThemeUpdate?: Promise<void>
  url: string
  html: string
  inspectOpen: boolean
  loading: boolean
  pendingLayout?: LayoutInput
  destroyed: boolean
}

/**
 * Owns one isolated native email preview and its optional DevTools, docked in the app or in a window.
 */
export class EmailPreview {
  private active?: ActivePreview
  private generation = 0
  private disposed = false
  private awaitingLayout = false
  private lastLayout?: LayoutInput
  private devtoolsBounds: Partial<Rectangle> = { width: 1000, height: 700 }
  private theme: 'light' | 'dark' = 'light'
  private readonly previewSession: Session
  private readonly devtoolsSession: Session
  private readonly popoverSession: Session
  private popoverView?: WebContentsView
  private popoverGeneration = 0
  private readonly hostContents: Electron.WebContents
  private readonly onHostNavigation: (_event: Electron.Event, _url: string, _inPlace: boolean, isMainFrame: boolean) => void
  private readonly onHostGone: () => void
  private readonly onWindowClosed: () => void
  private readonly onWindowResize: () => void
  private readonly onWindowMinimize: () => void
  private readonly onWindowRestore: () => void
  private readonly onPreviewRequest: (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void
  private readonly onDevtoolsRequest: (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void
  private readonly onPopoverRequest: (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void
  private readonly onPreviewDownload: (event: Electron.Event) => void
  private readonly onDevtoolsDownload: (event: Electron.Event) => void
  private readonly onPopoverDownload: (event: Electron.Event) => void

  /**
   * Binds controller lifetime and temporary hiding to its owned browser window.
   */
  constructor(private readonly window: BrowserWindow) {
    this.hostContents = window.webContents
    this.previewSession = session.fromPartition(`sandpost-email-${randomUUID()}`, { cache: false })
    this.devtoolsSession = session.fromPartition(`sandpost-email-devtools-${randomUUID()}`, { cache: false })
    this.popoverSession = session.fromPartition(`sandpost-email-popover-${randomUUID()}`, { cache: false })
    this.onPreviewRequest = (details, callback) => {
      const documentRequest = Boolean(this.active && details.url === this.active.url
        && details.resourceType === 'mainFrame' && details.method === 'GET')
      const inlineImage = details.url.startsWith('data:') && details.resourceType === 'image'
      callback({ cancel: !documentRequest && !inlineImage })
    }
    this.onDevtoolsRequest = (details, callback) => {
      callback({ cancel: !details.url.startsWith('devtools:') && !details.url.startsWith('chrome-devtools:') })
    }
    this.onPopoverRequest = (details, callback) => {
      callback({ cancel: !(details.resourceType === 'mainFrame' && details.url.startsWith('data:text/html')) })
    }
    this.onPreviewDownload = (event) => event.preventDefault()
    this.onDevtoolsDownload = (event) => event.preventDefault()
    this.onPopoverDownload = (event) => event.preventDefault()
    this.configureSession(this.previewSession, this.onPreviewRequest, this.onPreviewDownload)
    this.configureSession(this.devtoolsSession, this.onDevtoolsRequest, this.onDevtoolsDownload)
    this.configureSession(this.popoverSession, this.onPopoverRequest, this.onPopoverDownload)
    this.previewSession.protocol.handle(PREVIEW_SCHEME, async (request) => {
      const active = this.active
      if (!active || request.url !== active.url || request.method !== 'GET') return new Response(null, { status: 404 })
      return new Response(active.html, { headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': PREVIEW_CSP,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      } })
    })
    this.onHostNavigation = (_event, _url, inPlace, isMainFrame) => {
      if (isMainFrame && !inPlace) this.release()
    }
    this.onHostGone = () => this.release()
    this.onWindowClosed = () => this.dispose()
    this.onWindowResize = () => this.keepUntilLayout()
    this.onWindowMinimize = () => this.hideViews()
    this.onWindowRestore = () => this.hideUntilLayout()
    this.hostContents.on('did-start-navigation', this.onHostNavigation)
    this.hostContents.on('render-process-gone', this.onHostGone)
    this.window.on('closed', this.onWindowClosed)
    this.window.on('resize', this.onWindowResize)
    this.window.on('minimize', this.onWindowMinimize)
    this.window.on('restore', this.onWindowRestore)
  }

  /**
   * Installs deny-by-default permissions, downloads, and outbound request policy.
   */
  private configureSession(
    isolatedSession: Session,
    requestListener: (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void,
    downloadListener: (event: Electron.Event) => void,
  ): void {
    isolatedSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    isolatedSession.setPermissionCheckHandler(() => false)
    isolatedSession.on('will-download', downloadListener)
    isolatedSession.webRequest.onBeforeRequest(requestListener)
  }

  /**
   * Loads wrapped captured HTML into the stable isolated preview WebContents.
   */
  async show(input: unknown): Promise<void> {
    validatePreviewInput(input)
    if (this.disposed) throw new Error('Email preview controller has been disposed')
    const active = this.active ?? this.createPreview(input.id)
    const generation = ++this.generation
    active.generation = generation
    active.id = input.id
    active.html = input.html
    active.url = `sandpost-email://preview/${randomUUID()}`
    active.loading = true
    active.pendingLayout = undefined
    this.lastLayout = undefined
    this.hidePopover()
    active.preview.setVisible(false)
    this.awaitingLayout = true
    this.sendState(input.id, active.inspectOpen)
    try {
      await active.previewContents.loadURL(active.url)
    } catch (error) {
      if (this.active === active && active.generation === generation) {
        this.failActive(active, error)
        throw error
      }
      return
    }
    if (this.active !== active || active.generation !== generation || active.destroyed) return
    active.loading = false
    void followEmailScroll(
      active.previewContents,
      () => this.active === active && active.generation === generation && !active.destroyed,
      (distance) => {
        if (!this.hostContents.isDestroyed()) this.hostContents.send('sandpost:preview:scroll', { id: active.id, distance })
      },
    )
    if (active.pendingLayout) this.layout(active.pendingLayout)
  }

  /**
   * Applies the renderer's visible rectangle, converted from CSS pixels to window DIPs, and shows the
   * part of the email that the panel has reached there.
   */
  layout(input: unknown): void {
    if (!isLayoutInput(input) || !this.active || input.id !== this.active.id || this.disposed) return
    // A moved, resized or hidden preview leaves any link popover pointing at the wrong place.
    this.hidePopover()
    this.lastLayout = copyLayout(input)
    this.theme = input.theme
    this.synchronizeDevtoolsTheme(this.active)
    this.placeDockedDevtools(this.active)
    if (this.active.loading) {
      this.active.pendingLayout = this.lastLayout
      this.active.preview.setVisible(false)
      return
    }
    const content = this.window.getContentBounds()
    const zoom = this.hostContents.getZoomFactor()
    if (this.active.previewContents.getZoomFactor() !== zoom) this.active.previewContents.setZoomFactor(zoom)
    const preview = clipRectangle(input.preview, content.width, content.height, zoom)
    this.awaitingLayout = false
    this.active.preview.setBounds(preview ?? emptyRectangle())
    // Bounds are whole DIPs: the email moves by what rounding took from its top.
    if (preview && input.preview) placeEmail(this.active.previewContents, Math.max(0, input.offset + preview.y / zoom - input.preview.y))
    this.active.preview.setVisible(Boolean(preview) && !this.window.isMinimized())
  }

  /**
   * Opens or closes the isolated DevTools of the current message, or moves open ones between the app
   * and their own window without restarting them.
   */
  inspect(input: unknown): void {
    if (!isInspectInput(input) || !this.active || input.id !== this.active.id || this.disposed) return
    if (input.open && this.active.inspectOpen) {
      this.placeDevtools(this.active, input.placement)
      return
    }
    if (input.open === this.active.inspectOpen) return
    if (!input.open) {
      this.active.inspectOpen = false
      this.closeDevtools(this.active)
      this.sendState(input.id, false)
      return
    }
    try {
      this.openDevtools(this.active, input.placement)
      this.active.inspectOpen = true
      this.sendState(input.id, true)
      if (this.lastLayout && !this.awaitingLayout) this.layout(copyLayout(this.lastLayout))
    } catch (error) {
      this.failActive(this.active, error)
    }
  }

  /**
   * Brings the inspector's window to the front, also when it is minimized or on another desktop.
   */
  reveal(input: unknown): void {
    if (!this.active || releaseIdentifier(input) !== this.active.id || !this.active.devtoolsInitialized) return
    const devtoolsWindow = this.active.devtoolsWindow
    if (!devtoolsWindow) return
    if (devtoolsWindow.isMinimized()) devtoolsWindow.restore()
    devtoolsWindow.show()
  }

  /**
   * Shows the renderer's description of the link targeted in the native preview, or hides it.
   *
   * The popover is a separate native view above the email target: application UI never enters the
   * email document, and Vue cannot draw above native views. It sits beside the pointer, or at the
   * preview's lower edge when keyboard focus targets the link, and stays inside the preview.
   */
  async popover(input: unknown): Promise<void> {
    if (!isLinkPopoverInput(input) || this.disposed) return
    const active = this.active
    if (!active || input.id !== active.id) return
    if (!input.popover) { this.hidePopover(); return }
    if (active.loading || !this.lastLayout?.preview) return
    const generation = ++this.popoverGeneration
    const view = this.popoverView ?? this.createPopoverView()
    view.setVisible(false)
    const zoom = this.hostContents.getZoomFactor()
    if (view.webContents.getZoomFactor() !== zoom) view.webContents.setZoomFactor(zoom)
    try {
      await view.webContents.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(renderLinkPopover(input.popover, this.theme))}`)
    } catch {
      return
    }
    if (generation !== this.popoverGeneration || this.active !== active || this.disposed) return
    // The root element always fills the viewport, so measure the fixed-width card itself.
    const measured = await view.webContents.executeJavaScript(
      '(() => { const box = document.getElementById("card").getBoundingClientRect(); return [box.width, box.height] })()',
    ).catch(() => null) as unknown
    if (generation !== this.popoverGeneration || this.active !== active || this.disposed) return
    const card = Array.isArray(measured) && measured.length === 2 && measured.every((value) => typeof value === 'number' && Number.isFinite(value) && value > 0)
      ? measured as [number, number]
      : [288, 128]
    const width = card[0] + LINK_POPOVER_MARGIN * 2
    const height = card[1] + LINK_POPOVER_MARGIN * 2
    const bounds = this.popoverBounds(Math.ceil(width * zoom), Math.ceil(height * zoom))
    if (!bounds) return
    view.setBounds(bounds)
    view.setVisible(!this.window.isMinimized())
  }

  /**
   * Places the popover beside the pointer, or at the preview's lower left for keyboard focus.
   */
  private popoverBounds(width: number, height: number): Rectangle | null {
    const layout = this.lastLayout
    if (!layout?.preview) return null
    const content = this.window.getContentBounds()
    const preview = clipRectangle(layout.preview, content.width, content.height, this.hostContents.getZoomFactor())
    if (!preview || width > preview.width || height > preview.height) return null
    const cursor = screen.getCursorScreenPoint()
    const point = { x: cursor.x - (content.x ?? 0), y: cursor.y - (content.y ?? 0) }
    const pointerInside = point.x >= preview.x && point.x < preview.x + preview.width
      && point.y >= preview.y && point.y < preview.y + preview.height
    let x = pointerInside ? point.x + LINK_POPOVER_OFFSET.x : preview.x + 8
    let y = pointerInside ? point.y + LINK_POPOVER_OFFSET.y : preview.y + preview.height - height - 8
    if (pointerInside && y + height > preview.y + preview.height) y = point.y - height - LINK_POPOVER_OFFSET.x
    x = Math.max(preview.x, Math.min(x, preview.x + preview.width - width))
    y = Math.max(preview.y, Math.min(y, preview.y + preview.height - height))
    return { x: Math.round(x), y: Math.round(y), width, height }
  }

  /**
   * Creates the reusable, script-free popover view with a transparent background.
   */
  private createPopoverView(): WebContentsView {
    const view = new WebContentsView({
      webPreferences: {
        session: this.popoverSession, nodeIntegration: false, contextIsolation: true,
        sandbox: true, webSecurity: true,
        // It appears under the pointer, while the keys stay with the page.
        focusOnNavigation: false,
      },
    })
    this.popoverView = view
    view.setBackgroundColor('#00000000')
    view.setVisible(false)
    this.window.contentView.addChildView(view)
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    view.webContents.on('will-navigate', (event) => event.preventDefault())
    view.webContents.on('will-frame-navigate', (event) => event.preventDefault())
    view.webContents.on('destroyed', () => {
      if (this.popoverView === view) this.popoverView = undefined
    })
    return view
  }

  /**
   * Hides the link popover and discards any popover still loading.
   */
  private hidePopover(): void {
    this.popoverGeneration++
    this.popoverView?.setVisible(false)
  }

  /**
   * Removes and destroys the popover view.
   */
  private destroyPopover(): void {
    const view = this.popoverView
    if (!view) return
    this.popoverView = undefined
    this.popoverGeneration++
    try { this.window.contentView.removeChildView(view) } catch { /* Window may already be closing. */ }
    if (!view.webContents.isDestroyed()) view.webContents.close()
  }

  /**
   * Releases the current preview, optionally only when its message id matches.
   */
  release(input?: unknown): void {
    const id = releaseIdentifier(input)
    if (id === null) return
    if (this.active && id !== undefined && id !== this.active.id) return
    if (this.active) this.destroyActive(this.active)
    this.awaitingLayout = true
    this.lastLayout = undefined
  }

  /**
   * Creates the isolated email target with navigation and lifecycle handlers.
   */
  private createPreview(id: string): ActivePreview {
    const preview = new WebContentsView({
      webPreferences: {
        session: this.previewSession, nodeIntegration: false, contextIsolation: true,
        sandbox: true, webSecurity: true,
        // It loads with every message, hidden: with the focus it would take the keys from the page.
        focusOnNavigation: false,
      },
    })
    const record: ActivePreview = {
      id, generation: ++this.generation, preview, previewContents: preview.webContents,
      url: '', html: '', inspectOpen: false, loading: false,
      destroyed: false,
    }
    this.active = record
    this.window.contentView.addChildView(preview)
    preview.setVisible(false)
    preview.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    preview.webContents.on('will-navigate', (event) => event.preventDefault())
    preview.webContents.on('will-frame-navigate', (event) => event.preventDefault())
    preview.webContents.on('will-redirect', (event) => event.preventDefault())
    preview.webContents.on('will-attach-webview', (event) => event.preventDefault())
    preview.webContents.on('content-bounds-updated', (event) => event.preventDefault())
    // Chromium reports the link under the pointer or keyboard focus, as for its status bubble,
    // so link popovers need no script or listener inside the email document.
    preview.webContents.on('update-target-url', (_event, url) => {
      if (this.active !== record || record.destroyed) return
      if (!url) this.hidePopover()
      if (!this.hostContents.isDestroyed()) this.hostContents.send('sandpost:preview:link', { id: record.id, url: url || null })
    })
    preview.webContents.on('render-process-gone', (_event, details) => this.failActive(record, new Error(details.reason)))
    preview.webContents.on('destroyed', () => {
      if (this.active === record && !record.destroyed) this.failActive(record, new Error('Email preview was destroyed unexpectedly'))
    })
    preview.webContents.on('devtools-closed', () => {
      if (this.active !== record || !record.inspectOpen) return
      record.inspectOpen = false
      this.closeDevtools(record)
      this.sendState(record.id, false)
    })
    return record
  }

  /**
   * Creates a fresh DevTools view in its place before attaching Electron's inspector. It appears only
   * once its theme is applied.
   */
  private openDevtools(active: ActivePreview, placement: InspectorPlacement): void {
    if (active.devtools) return
    const devtools = new WebContentsView({
      webPreferences: {
        session: this.devtoolsSession, nodeIntegration: false, contextIsolation: true,
        // The frontend starts before it is shown.
        sandbox: true, webSecurity: true, backgroundThrottling: false,
      },
    })
    active.devtools = devtools
    active.devtoolsContents = devtools.webContents
    devtools.setBackgroundColor(this.theme === 'dark' ? '#202124' : '#ffffff')
    if (placement === 'window') this.createDevtoolsWindow(active, devtools)
    else this.dockDevtools(devtools)
    devtools.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    devtools.webContents.on('will-navigate', (event) => event.preventDefault())
    devtools.webContents.on('will-frame-navigate', (event) => event.preventDefault())
    devtools.webContents.on('will-redirect', (event) => event.preventDefault())
    devtools.webContents.on('will-attach-webview', (event) => event.preventDefault())
    devtools.webContents.on('content-bounds-updated', (event) => event.preventDefault())
    devtools.webContents.on('render-process-gone', (_event, details) => this.failActive(active, new Error(details.reason)))
    devtools.webContents.on('destroyed', () => {
      if (this.active === active && active.devtools === devtools) this.failActive(active, new Error('Email preview DevTools was destroyed unexpectedly'))
    })
    const contents = devtools.webContents
    const revealThemed = async () => {
      if (this.active !== active || active.devtools !== devtools) return
      try {
        active.devtoolsReady = true
        let initializedTheme: 'light' | 'dark'
        do {
          initializedTheme = this.theme
          await this.synchronizeDevtoolsTheme(active)
          if (this.active !== active || active.devtools !== devtools) return
        } while (initializedTheme !== this.theme)
        active.devtoolsInitialized = true
        active.devtoolsWindow?.show()
        this.placeDockedDevtools(active)
        this.sendState(active.id, active.inspectOpen)
      } catch (error: unknown) {
        console.error('Email DevTools initialization failed:', error)
        if (this.active === active && active.devtools === devtools) this.failActive(active, error)
      }
    }
    active.previewContents.once('devtools-opened', revealThemed)
    contents.once('destroyed', () => active.previewContents.removeListener('devtools-opened', revealThemed))
    active.previewContents.setDevToolsWebContents(devtools.webContents)
    active.previewContents.openDevTools({ mode: 'detach', activate: false })
  }

  /**
   * Gives the DevTools view a window of its own, filled by it, where the last one was. Closing the
   * window closes the inspector.
   */
  private createDevtoolsWindow(active: ActivePreview, devtools: WebContentsView): void {
    const devtoolsWindow = new BaseWindow({
      ...this.devtoolsBounds, minWidth: 480, minHeight: 320, show: false, title: 'Sandpost DevTools', autoHideMenuBar: true,
      backgroundColor: this.theme === 'dark' ? '#202124' : '#ffffff',
    })
    active.devtoolsWindow = devtoolsWindow
    const fill = () => {
      const { width, height } = devtoolsWindow.getContentBounds()
      devtools.setBounds({ x: 0, y: 0, width, height })
    }
    devtoolsWindow.contentView.addChildView(devtools)
    devtools.setVisible(true)
    fill()
    devtoolsWindow.on('resize', fill)
    devtoolsWindow.on('focus', () => { if (!devtools.webContents.isDestroyed()) devtools.webContents.focus() })
    // Not prevented: that would also cancel quitting the app.
    devtoolsWindow.on('close', () => {
      if (this.active !== active || active.devtoolsWindow !== devtoolsWindow) return
      active.inspectOpen = false
      this.closeDevtools(active)
      this.sendState(active.id, false)
    })
  }

  /**
   * Adds the DevTools view to the app's window, hidden until the renderer says where it goes.
   */
  private dockDevtools(devtools: WebContentsView): void {
    devtools.setVisible(false)
    this.window.contentView.addChildView(devtools)
  }

  /**
   * Moves open DevTools between the app's window and their own, keeping their state.
   */
  private placeDevtools(active: ActivePreview, placement: InspectorPlacement): void {
    const devtools = active.devtools
    if (!devtools || (placement === 'window') === Boolean(active.devtoolsWindow)) return
    this.detachDevtools(active, devtools)
    if (placement === 'window') {
      this.createDevtoolsWindow(active, devtools)
      if (active.devtoolsInitialized) active.devtoolsWindow?.show()
    } else {
      this.dockDevtools(devtools)
      this.placeDockedDevtools(active)
    }
    this.sendState(active.id, true)
  }

  /**
   * Puts docked DevTools where the renderer keeps room for them, or hides them without any.
   */
  private placeDockedDevtools(active: ActivePreview): void {
    if (!active.devtools || active.devtoolsWindow) return
    const content = this.window.getContentBounds()
    const bounds = clipRectangle(this.lastLayout?.devtools ?? null, content.width, content.height, this.hostContents.getZoomFactor())
    if (bounds) active.devtools.setBounds(bounds)
    active.devtools.setVisible(Boolean(bounds && active.devtoolsInitialized) && !this.window.isMinimized())
  }

  /**
   * Takes the DevTools view out of the app or of its window, which goes away and leaves its place.
   */
  private detachDevtools(active: ActivePreview, devtools: WebContentsView): void {
    const devtoolsWindow = active.devtoolsWindow
    active.devtoolsWindow = undefined
    try { (devtoolsWindow ?? this.window).contentView.removeChildView(devtools) } catch { /* Window may already be closing. */ }
    if (!devtoolsWindow || devtoolsWindow.isDestroyed()) return
    this.devtoolsBounds = devtoolsWindow.getNormalBounds()
    devtoolsWindow.destroy()
  }

  /**
   * Apply the app's resolved theme through Chromium's native live appearance setting.
   */
  private synchronizeDevtoolsTheme(active: ActivePreview): Promise<void> | undefined {
    const contents = active.devtoolsContents
    if (!contents || !active.devtoolsReady) return
    if (active.devtoolsTheme === this.theme) return active.devtoolsThemeUpdate
    active.devtoolsTheme = this.theme
    const background = this.theme === 'dark' ? '#202124' : '#ffffff'
    active.devtools?.setBackgroundColor(background)
    active.devtoolsWindow?.setBackgroundColor(background)
    active.devtoolsThemeUpdate = applyDevtoolsTheme(contents, this.theme).catch((error: unknown) => {
      if (this.active === active && active.devtoolsContents === contents) this.failActive(active, error)
    })
    return active.devtoolsThemeUpdate
  }

  /**
   * Closes the inspector frontend and destroys it with any window of its own.
   */
  private closeDevtools(active: ActivePreview): void {
    const devtools = active.devtools
    const devtoolsContents = active.devtoolsContents
    if (!devtools || !devtoolsContents) return
    active.devtools = undefined
    active.devtoolsContents = undefined
    active.devtoolsReady = false
    active.devtoolsInitialized = false
    active.devtoolsTheme = undefined
    active.devtoolsThemeUpdate = undefined
    try { active.previewContents.closeDevTools() } catch { /* WebContents may already be gone. */ }
    this.detachDevtools(active, devtools)
    // Electron 44's external DevTools delegate handles close() by closing the inspector,
    // leaving its caller-owned WebContents alive. Its native destroy binding releases it.
    // https://github.com/electron/electron/blob/v44.5.1/shell/browser/api/electron_api_web_contents.cc
    if (!devtoolsContents.isDestroyed()) {
      const ownedContents = devtoolsContents as Electron.WebContents & { destroy(): void }
      ownedContents.destroy()
    }
  }

  /**
   * Hides the native email until the renderer reports its resized layout.
   */
  private hideUntilLayout(): void {
    this.awaitingLayout = true
    this.lastLayout = undefined
    this.hideViews()
    this.notifyLayoutRequired()
  }

  /**
   * Keeps the views where they are until the renderer places them in the resized window. Hiding them
   * meanwhile would flash at every step of a drag of the window's edge.
   */
  private keepUntilLayout(): void {
    this.hidePopover()
    this.notifyLayoutRequired()
  }

  /**
   * Requests a fresh renderer layout after resize or restoration.
   */
  private notifyLayoutRequired(): void {
    if (this.active) this.sendState(this.active.id, this.active.inspectOpen)
  }

  /**
   * Hides what is drawn above the app without changing the inspector's state.
   */
  private hideViews(): void {
    this.active?.preview.setVisible(false)
    if (!this.active?.devtoolsWindow) this.active?.devtools?.setVisible(false)
    this.hidePopover()
  }

  /**
   * Reports inspector state to the trusted renderer.
   */
  private sendState(id: string, open: boolean, error?: string): void {
    const ready = Boolean(open && this.active?.id === id && this.active.devtoolsInitialized)
    if (!this.hostContents.isDestroyed()) this.hostContents.send('sandpost:preview:state', { id, open, ready, ...(error ? { error } : {}) })
  }

  /**
   * Reports unexpected failure and releases both isolated surfaces.
   */
  private failActive(active: ActivePreview, error: unknown): void {
    if (this.active !== active || active.destroyed) return
    this.sendState(active.id, false, error instanceof Error ? error.message.slice(0, 500) : 'Email preview failed')
    this.destroyActive(active)
  }

  /**
   * Removes the native email and its DevTools, destroying their current WebContents.
   */
  private destroyActive(active: ActivePreview): void {
    if (active.destroyed) return
    active.destroyed = true
    if (this.active === active) this.active = undefined
    this.generation++
    this.hidePopover()
    this.closeDevtools(active)
    try { this.window.contentView.removeChildView(active.preview) } catch { /* Window may already be closing. */ }
    if (!active.previewContents.isDestroyed()) active.previewContents.close()
  }

  /**
   * Removes host lifecycle listeners and all active native preview resources.
   */
  private dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.destroyActiveIfPresent()
    this.destroyPopover()
    for (const [isolatedSession, downloadListener] of [
      [this.previewSession, this.onPreviewDownload],
      [this.devtoolsSession, this.onDevtoolsDownload],
      [this.popoverSession, this.onPopoverDownload],
    ] as const) {
      isolatedSession.webRequest.onBeforeRequest(null)
      isolatedSession.removeListener('will-download', downloadListener)
      isolatedSession.setPermissionRequestHandler(null)
      isolatedSession.setPermissionCheckHandler(null)
    }
    this.previewSession.protocol.unhandle(PREVIEW_SCHEME)
    this.hostContents.removeListener('did-start-navigation', this.onHostNavigation)
    this.hostContents.removeListener('render-process-gone', this.onHostGone)
    this.window.removeListener('closed', this.onWindowClosed)
    this.window.removeListener('resize', this.onWindowResize)
    this.window.removeListener('minimize', this.onWindowMinimize)
    this.window.removeListener('restore', this.onWindowRestore)
  }

  /**
   * Releases a current preview while preserving the controller for future shows.
   */
  private destroyActiveIfPresent(): void {
    if (this.active) this.destroyActive(this.active)
  }
}

/**
 * Changes the theme of the DevTools frontend and waits until it is drawn, so its window never appears
 * in another one. Chromium creates each setting only when something first uses it, so the theme is
 * waited for; if it never appears, that is logged and the inspector still opens. Settings of a
 * single panel may never exist and must not be used here.
 */
async function applyDevtoolsTheme(contents: Electron.WebContents, theme: 'light' | 'dark'): Promise<void> {
  // Chromium calls its light theme "default" and updates open panels on setting changes.
  const problem: unknown = await contents.executeJavaScript(`(async () => {
    const Common = await import('./core/common/common.js');
    const pause = (time) => new Promise((resolve) => setTimeout(resolve, time));
    const deadline = Date.now() + 3000;
    let problem = 'the theme was not drawn';
    while (Date.now() < deadline) {
      try {
        const setting = Common.Settings.Settings.instance().moduleSetting('ui-theme');
        if (setting.get() !== ${JSON.stringify(theme === 'dark' ? 'dark' : 'default')}) setting.set(${JSON.stringify(theme === 'dark' ? 'dark' : 'default')});
        const drawn = document.body?.childElementCount > 0
          && document.documentElement.classList.contains('theme-with-dark-background') === ${theme === 'dark'};
        if (drawn) {
          // A hidden window may not run animation frames.
          await Promise.race([new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))), pause(150)]);
          return null;
        }
      } catch (error) {
        problem = String(error);
      }
      await pause(20);
    }
    return problem;
  })()`)
  if (typeof problem === 'string') console.warn('Email DevTools theme not applied:', problem)
}

/**
 * Validates the untrusted preview payload and its UTF-8 byte bound.
 */
export function validatePreviewInput(input: unknown): asserts input is PreviewInput {
  if (!isRecord(input) || !isIdentifier(input.id) || typeof input.html !== 'string' || Buffer.byteLength(input.html, 'utf8') > MAX_HTML_BYTES) {
    throw new TypeError('Invalid email preview payload')
  }
}

/**
 * Validates controller layout messages without coercing primitive values.
 */
export function isLayoutInput(input: unknown): input is LayoutInput {
  return isRecord(input) && isIdentifier(input.id) && isRectangleOrNull(input.preview)
    && typeof input.offset === 'number' && input.offset >= 0 && input.offset <= MAX_EMAIL_OFFSET
    && isRectangleOrNull(input.devtools)
    && (input.theme === 'light' || input.theme === 'dark')
}

/**
 * Validates inspector commands without coercing primitive values.
 */
export function isInspectInput(input: unknown): input is InspectInput {
  return isRecord(input) && isIdentifier(input.id) && typeof input.open === 'boolean'
    && (input.placement === 'docked' || input.placement === 'window')
}

/**
 * Validates full or message-scoped release payloads without coercion.
 */
export function isReleaseInput(input: unknown): input is string | { id: string } | undefined {
  if (input === undefined || isIdentifier(input)) return true
  return isRecord(input) && Object.keys(input).length === 1 && Object.hasOwn(input, 'id') && isIdentifier(input.id)
}

/**
 * Validates a link popover command: a bounded plain-text description, or null to hide it.
 */
export function isLinkPopoverInput(input: unknown): input is LinkPopoverInput {
  if (!isRecord(input) || !isIdentifier(input.id)) return false
  if (input.popover === null) return true
  const popover = input.popover
  return isRecord(popover)
    && LINK_POPOVER_TONES.has(popover.tone as LinkPopoverTone)
    && isBoundedText(popover.title, 200) && isBoundedText(popover.status, 200)
    && isBoundedText(popover.explanation, 500) && isBoundedText(popover.checked, 200)
    && (popover.destination === null || isBoundedText(popover.destination, 2400))
}

/**
 * Accepts a string of at most the given number of UTF-16 units.
 */
function isBoundedText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length <= maximum
}

/**
 * Escapes text for HTML element content; the popover contains no attributes from input.
 */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

/**
 * Builds the static popover document in the application's popover style for the active theme.
 */
export function renderLinkPopover(content: LinkPopoverContent, theme: 'light' | 'dark'): string {
  const colors = theme === 'dark'
    ? { background: 'oklch(0.205 0 0)', foreground: 'oklch(0.985 0 0)', muted: 'oklch(0.708 0 0)', ring: 'oklch(0.985 0 0 / 10%)', success: 'oklch(0.723 0.192 149.58)', destructive: 'oklch(0.704 0.191 22.216)', warning: 'oklch(0.828 0.189 84.43)' }
    : { background: 'oklch(1 0 0)', foreground: 'oklch(0.145 0 0)', muted: 'oklch(0.556 0 0)', ring: 'oklch(0.145 0 0 / 10%)', success: 'oklch(0.627 0.17 149.2)', destructive: 'oklch(0.577 0.245 27.325)', warning: 'oklch(0.769 0.165 70.08)' }
  const dot = content.tone === 'muted' ? `color-mix(in oklch, ${colors.muted} 50%, transparent)` : colors[content.tone]
  const line = (text: string, style: string) => `<p style="${style}">${escapeHtml(text)}</p>`
  const small = 'margin:0;font-size:12px;line-height:16px'
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>`
    + `html{margin:0;background:transparent}body{margin:0;padding:${LINK_POPOVER_MARGIN}px;background:transparent}`
    + `#card{box-sizing:border-box;width:288px;display:flex;flex-direction:column;gap:4px;padding:10px;border-radius:10px;background:${colors.background};color:${colors.foreground};`
    + `box-shadow:0 0 0 1px ${colors.ring},0 4px 6px -1px rgb(0 0 0 / 10%),0 2px 4px -2px rgb(0 0 0 / 10%);font:14px/20px "Geist Variable",Geist,ui-sans-serif,system-ui,-apple-system,sans-serif;overflow-wrap:anywhere}`
    + `</style></head><body><div id="card" role="tooltip">`
    + `<p style="margin:0;display:flex;align-items:center;gap:6px;font-weight:500"><span style="width:6px;height:6px;border-radius:50%;background:${dot};flex:none"></span>${escapeHtml(content.title)}</p>`
    + line(content.status, `${small};font-weight:500;font-variant-numeric:tabular-nums`)
    + line(content.explanation, `${small};color:${colors.muted}`)
    + (content.destination ? line(content.destination, `${small};color:${colors.muted}`) : '')
    + line(content.checked, `${small};color:${colors.muted}`)
    + '</div></body></html>'
}

/**
 * Copies validated layout values so later caller mutation cannot change pending state.
 */
function copyLayout(input: LayoutInput): LayoutInput {
  return {
    id: input.id,
    preview: input.preview ? { ...input.preview } : null,
    offset: input.offset,
    devtools: input.devtools ? { ...input.devtools } : null,
    theme: input.theme,
  }
}

/**
 * Accepts no payload for full release, or a validated message id for scoped release.
 */
function releaseIdentifier(input: unknown): string | null | undefined {
  if (!isReleaseInput(input)) return null
  return input === undefined ? undefined : isIdentifier(input) ? input : input.id
}

/**
 * Accepts bounded, non-empty message identifiers.
 */
function isIdentifier(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 200
}

/**
 * Checks an object without accepting arrays or primitive wrappers.
 */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * Validates rectangles and null hidden states, including finite sane values.
 */
function isRectangleOrNull(value: unknown): value is Rectangle | null {
  if (value === null) return true
  if (!isRecord(value)) return false
  return ['x', 'y', 'width', 'height'].every((key) => typeof value[key] === 'number'
    && Number.isFinite(value[key]) && Math.abs(value[key] as number) <= MAX_RECTANGLE_VALUE)
    && (value.width as number) > 0 && (value.height as number) > 0
}

/**
 * Clips CSS-pixel coordinates to the host's DIP content bounds.
 */
function clipRectangle(rectangle: Rectangle | null, width: number, height: number, zoom: number): Rectangle | null {
  if (!rectangle) return null
  const scale = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  const left = Math.max(0, Math.ceil(rectangle.x * scale))
  const top = Math.max(0, Math.ceil(rectangle.y * scale))
  const right = Math.min(width, Math.floor((rectangle.x + rectangle.width) * scale))
  const bottom = Math.min(height, Math.floor((rectangle.y + rectangle.height) * scale))
  return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null
}

/**
 * Returns a zero-area rectangle for a hidden WebContentsView.
 */
function emptyRectangle(): Rectangle {
  return { x: 0, y: 0, width: 0, height: 0 }
}
