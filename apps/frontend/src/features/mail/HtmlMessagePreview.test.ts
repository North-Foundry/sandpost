import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { createRenderer, nextTick, ssrContextKey } from 'vue'
import * as VueRuntime from 'vue'
import type { LinkCheckResult } from '@/api/contracts'
import type { SandpostEmailPreviewBridge } from '@/api/desktop'
import { i18n } from '@/i18n'

const theme = vi.hoisted(() => ({ isDark: null as import('vue').Ref<boolean> | null }))
const hoverCards = vi.hoisted(() => [] as { description: unknown, anchor: unknown }[])

vi.mock('./LinkCheckHoverCard.vue', async () => {
  const { defineComponent, h } = await vi.importActual<typeof import('vue')>('vue')
  return {
    default: defineComponent({
      props: ['description', 'anchor'],

      /**
       * Record the hover card state the preview requests.
       */
      setup: (props) => {
        hoverCards.push(props)
        return () => h('aside')
      }
    })
  }
})

vi.mock('@/composables/useTheme', async () => {
  const { ref } = await vi.importActual<typeof import('vue')>('vue')
  const isDark = ref(false)
  theme.isDark = isDark
  return {
    /**
     * Expose the controllable appearance state used by the preview test.
     */
    useTheme: () => ({ isDark })
  }
})

interface HostNode {
  type: string,
  props: Record<string, unknown>,
  children: HostNode[],
  parent: HostNode | null,
  text?: string,
  style?: Record<string, string>,
  clientHeight: number,

  /**
   * Provide the scrolling operation expected by the preview without a browser layout engine.
   */
  scrollIntoView: () => void,

  /**
   * Return the geometry supplied by the host-node stub for preview layout calculations.
   */
  getBoundingClientRect: () => DOMRect,

  /**
   * Return the client rectangles supplied by the host-node stub for visibility checks.
   */
  getClientRects: () => DOMRect[]
}


const renderer = createRenderer<HostNode, HostNode>({
  /**
   * Create an element host node with the state required by the custom Vue test renderer.
   */
  createElement: (type) => ({
    type, props: {}, children: [], parent: null, clientHeight: 420,
    style: {},

    /**
     * Provide the scrolling operation expected by the preview without a browser layout engine.
     */
    scrollIntoView: () => { },

    /**
     * Return the geometry supplied by the host-node stub for preview layout calculations.
     */
    getBoundingClientRect: () => ({
      x: 0, y: 0, left: 0, top: 0, right: 500, bottom: 420, width: 500, height: 420,

      /**
       * Provide the JSON serialization stub required by the test rectangle.
       */
      toJSON: () => ({})
    }),

    /**
     * Return the client rectangles supplied by the host-node stub for visibility checks.
     */
    getClientRects: () => [{} as DOMRect]
  }),

  /**
   * Create a text host node for the custom Vue test renderer.
   */
  createText: (text) => ({
    type: '#text', text, props: {}, children: [], parent: null, clientHeight: 0,

    /**
     * Provide the scrolling operation expected by the preview without a browser layout engine.
     */
    scrollIntoView: () => { },

    /**
     * Return the geometry supplied by the host-node stub for preview layout calculations.
     */
    getBoundingClientRect: () => ({} as DOMRect),

    /**
     * Return the client rectangles supplied by the host-node stub for visibility checks.
     */
    getClientRects: () => []
  }),

  /**
   * Create a comment host node for the custom Vue test renderer.
   */
  createComment: (text) => ({
    type: '#comment', text, props: {}, children: [], parent: null, clientHeight: 0,

    /**
     * Provide the scrolling operation expected by the preview without a browser layout engine.
     */
    scrollIntoView: () => { },

    /**
     * Return the geometry supplied by the host-node stub for preview layout calculations.
     */
    getBoundingClientRect: () => ({} as DOMRect),

    /**
     * Return the client rectangles supplied by the host-node stub for visibility checks.
     */
    getClientRects: () => []
  }),

  /**
   * Update the text stored on a host node by the custom Vue test renderer.
   */
  setText: (node, text) => { node.text = text },

  /**
   * Replace an element host node text and clear its previous child nodes.
   */
  setElementText: (node, text) => { node.text = text; node.children = [] },

  /**
   * Store the updated component attribute on its host-node test double.
   */
  patchProp: (node, key, _previous, next) => { node.props[key] = next },

  /**
   * Attach a host node to its test parent at the requested anchor and record its parent.
   */
  insert: (node, parent, anchor) => {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    if (index < 0) parent.children.push(node)
    else parent.children.splice(index, 0, node)
    node.parent = parent
  },

  /**
   * Detach the host node from its recorded test parent.
   */
  remove: (node) => {
    if (node.parent) node.parent.children.splice(node.parent.children.indexOf(node), 1)
    node.parent = null
  },

  /**
   * Return the parent recorded for this host node by the custom Vue test renderer.
   */
  parentNode: (node) => node.parent,

  /**
   * Return the next host node in the test parent, or null at the end of its children.
   */
  nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,

  /**
   * Insert a static-content host node and return its start and end nodes to Vue.
   */
  insertStaticContent: (content, parent, anchor) => {
    const node: HostNode = {
      type: '#static', text: content, props: {}, children: [], parent: null, clientHeight: 0,

      /**
       * Provide the scrolling operation expected by the preview without a browser layout engine.
       */
      scrollIntoView: () => { },

      /**
       * Return the geometry supplied by the host-node stub for preview layout calculations.
       */
      getBoundingClientRect: () => ({} as DOMRect),

      /**
       * Return the client rectangles supplied by the host-node stub for visibility checks.
       */
      getClientRects: () => []
    }
    const index = anchor ? parent.children.indexOf(anchor) : -1
    if (index < 0) parent.children.push(node)
    else parent.children.splice(index, 0, node)
    node.parent = parent
    return [node, node]
  }
})

const componentSource = await import('./HtmlMessagePreview.vue?raw')
const descriptor = parse(componentSource.default, { filename: 'HtmlMessagePreview.vue' }).descriptor
const bindings = compileScript(descriptor, { id: 'html-message-preview-test' }).bindings
const compiledTemplate = compileTemplate({
  id: 'html-message-preview-test', filename: 'HtmlMessagePreview.vue', source: descriptor.template!.content,
  compilerOptions: { bindingMetadata: bindings }
})
const render = new Function('VueRuntime', compiledTemplate.code
  .replace(/^import \{([\s\S]*?)\} from "vue"\s*;?\s*/m, (_line, names: string) =>
    `const {${names.replace(/\s+as\s+/g, ': ')}} = VueRuntime;`)
  .replace('export function render', 'return function render'))(VueRuntime) as (this: unknown) => unknown
const { default: HtmlMessagePreview } = await import('./HtmlMessagePreview.vue')
  ; (HtmlMessagePreview).render = render

let root: HostNode
let frames: Map<number, FrameRequestCallback>
let cancelledFrames: number[]
let observer: { observe: ReturnType<typeof vi.fn>, disconnect: ReturnType<typeof vi.fn> }
let bridge: SandpostEmailPreviewBridge

/**
 * Return every descendant matching a host tag.
 */
function findNodes(node: HostNode, type: string): HostNode[] {
  return [...(node.type === type ? [node] : []), ...node.children.flatMap((child) => findNodes(child, type))]
}

/**
 * Set browser stubs and an optional native preview bridge for component lifecycle tests.
 */
function installEnvironment(native = false): void {
  frames = new Map()
  cancelledFrames = []
  let nextFrame = 0
  observer = { observe: vi.fn(), disconnect: vi.fn() }
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { const id = ++nextFrame; frames.set(id, callback); return id })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => cancelledFrames.push(id))
  vi.stubGlobal('ResizeObserver', class { observe = observer.observe; disconnect = observer.disconnect })
  vi.stubGlobal('crypto', {
    /**
     * Return a deterministic identifier for the preview lifecycle test environment.
     */
    randomUUID: () => `uuid-${nextFrame}`
  })
  vi.stubGlobal('window', { innerWidth: 1000, innerHeight: 1000, addEventListener: vi.fn(), removeEventListener: vi.fn(), sandpost: native ? { runtime: 'electron', preview: bridge } : undefined })
  vi.stubGlobal('document', { hidden: false, querySelectorAll: vi.fn(() => []), addEventListener: vi.fn(), removeEventListener: vi.fn() })
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible', display: 'block', overflowX: 'visible', overflowY: 'visible' }))
}

/**
 * Flush Vue updates and promise continuations after bridge activity.
 */
async function flush(): Promise<void> {
  for (let index = 0; index < 4; index += 1) { await Promise.resolve(); await nextTick() }
}

beforeEach(() => {
  theme.isDark!.value = false
  root = {
    type: 'root', props: {}, children: [], parent: null, clientHeight: 0,

    /**
     * Provide the scrolling operation expected by the preview without a browser layout engine.
     */
    scrollIntoView: () => { },

    /**
     * Return the geometry supplied by the host-node stub for preview layout calculations.
     */
    getBoundingClientRect: () => ({} as DOMRect),

    /**
     * Return the client rectangles supplied by the host-node stub for visibility checks.
     */
    getClientRects: () => []
  }
  bridge = {
    show: vi.fn(async () => undefined), layout: vi.fn(async () => undefined), inspect: vi.fn(async () => undefined), reveal: vi.fn(async () => undefined), release: vi.fn(async () => undefined),
    subscribe: vi.fn(() => vi.fn())
  }
  installEnvironment()
})

afterEach(() => vi.unstubAllGlobals())

/**
 * Mount the preview with the shared English i18n plugin.
 */
function mountPreview(props: { document: string, messageIdentifier: string, linkResults?: Map<string, LinkCheckResult>, now?: number, onInspectable?: (inspectable: boolean) => void, onInspectorReady?: (ready: boolean) => void, 'onUpdate:inspecting'?: (inspecting: boolean) => void }) {
  i18n.global.locale.value = 'en'
  const app = renderer.createApp(HtmlMessagePreview, props)
  app.use(i18n)
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  return app
}

/**
 * Open or close the inspector as the message's tabs do.
 */
function setInspecting(app: ReturnType<typeof mountPreview>, inspecting: boolean) {
  app._instance!.props.inspecting = inspecting
}

describe('HtmlMessagePreview', () => {
  it('keeps browser previews in the iframe without inspector UI, native API calls, or animation frames', async () => {
    const app = mountPreview({ document: '<p>body</p>', messageIdentifier: 'message-1' })
    await flush()
    expect(findNodes(root, 'iframe')).toHaveLength(1)
    expect(findNodes(root, 'button')).toHaveLength(0)
    expect(bridge.show).not.toHaveBeenCalled()
    expect(frames.size).toBe(0)
    app.unmount()
  })

  it('shows the actual document natively, toggles inspector state, handles close notifications, and releases on unmount', async () => {
    installEnvironment(true)
    const closed = vi.fn()
    const app = mountPreview({ 'document': '<p>actual email</p>', 'messageIdentifier': 'message-1', 'onUpdate:inspecting': closed })
    await flush()
    expect(bridge.show).toHaveBeenCalledWith(expect.objectContaining({ id: expect.stringContaining('message-1'), html: '<p>actual email</p>' }))

    setInspecting(app, true)
    await flush()
    expect(bridge.inspect).toHaveBeenLastCalledWith(expect.objectContaining({ open: true }))

    setInspecting(app, false)
    await flush()
    expect(bridge.inspect).toHaveBeenLastCalledWith(expect.objectContaining({ open: false }))

    const listener = vi.mocked(bridge.subscribe).mock.calls[0][0]
    setInspecting(app, true)
    await flush()
    listener({ id: vi.mocked(bridge.show).mock.calls[0][0].id, open: false })
    expect(closed).not.toHaveBeenCalled()
    listener({ id: vi.mocked(bridge.show).mock.calls[0][0].id, open: true })
    listener({ id: vi.mocked(bridge.show).mock.calls[0][0].id, open: false })
    expect(closed).toHaveBeenCalledExactlyOnceWith(false)
    setInspecting(app, false)
    await flush()
    app.unmount()
    expect(bridge.release).toHaveBeenCalledWith(vi.mocked(bridge.show).mock.calls[0][0].id)
    expect(cancelledFrames.length).toBeGreaterThan(0)
  })

  it.each([false, true])('updates native layout when the shared theme changes from %s', async (initialDark) => {
    theme.isDark!.value = initialDark
    installEnvironment(true)
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'theme' })
    await flush()

    ;[...frames.values()].at(-1)?.(0)
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ theme: initialDark ? 'dark' : 'light' }))

    setInspecting(app, true)
    await flush()
    expect(bridge.inspect).toHaveBeenLastCalledWith(expect.objectContaining({ open: true }))
    const inspectCallsWhileOpen = vi.mocked(bridge.inspect).mock.calls.length
    const target = vi.mocked(bridge.show).mock.calls[0][0]

    theme.isDark!.value = !initialDark
    await flush()
    ;[...frames.values()].at(-1)?.(0)
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ theme: initialDark ? 'light' : 'dark' }))
    expect(bridge.show).toHaveBeenCalledTimes(1)
    expect(vi.mocked(bridge.show).mock.calls[0][0].id).toBe(target.id)
    expect(bridge.inspect).toHaveBeenCalledTimes(inspectCallsWhileOpen)

    const updatedLayoutCalls = vi.mocked(bridge.layout).mock.calls.length
      ;[...frames.values()].at(-1)?.(0)
    await flush()
    expect(bridge.layout).toHaveBeenCalledTimes(updatedLayoutCalls)
    app.unmount()
  })

  it('keeps the native preview hidden until a closing overlay has left the screen', async () => {
    installEnvironment(true)
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'overlay' })
    await flush()
    setInspecting(app, true)
    await flush()

    const overlay = { dataset: { state: 'open' }, getClientRects: () => [{}], getAnimations: vi.fn(() => [] as { playState: string }[]) }
    vi.mocked(document.querySelectorAll).mockReturnValue([overlay] as never)

    /**
     * Run the next layout frame and return the bounds given to the native preview.
     */
    const nextBounds = async () => {
      [...frames.values()].at(-1)?.(0)
      await flush()
      return vi.mocked(bridge.layout).mock.lastCall![0].preview
    }
    expect(await nextBounds()).toBeNull()

    overlay.dataset.state = 'closed'
    overlay.getAnimations.mockReturnValue([{ playState: 'running' }])
    expect(await nextBounds()).toBeNull()

    overlay.getAnimations.mockReturnValue([{ playState: 'finished' }])
    expect(await nextBounds()).not.toBeNull()
    app.unmount()
  })

  it('leaves the email to the iframe until the inspector opens', async () => {
    installEnvironment(true)
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'closed' })
    await flush()
    ;[...frames.values()].at(-1)?.(0)
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ preview: null }))
    expect(findNodes(root, 'iframe')[0].props.style).toMatchObject({ visibility: 'visible' })
    app.unmount()
  })

  it.each([
    { name: 'gives the frame the height of the whole email', fits: true, overflow: 'hidden' },
    { name: 'keeps the scrolling of an email that outgrows any frame', fits: false, overflow: '' }
  ])('$name', async ({ fits, overflow }) => {
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'height' })
    await flush()
    const frame = findNodes(root, 'iframe')[0] as HostNode & { contentDocument?: unknown, style: Record<string, string> }
    frame.clientHeight = 0
    const email = { scrollHeight: 1800, clientHeight: 0, style: { overflowY: '' }, ownerDocument: { body: {}, addEventListener: vi.fn() } }
    frame.contentDocument = { documentElement: email }

    /*
     * The frame takes the measured height only after the panel has rendered it.
     */
    ; (frame.props.onLoad as () => void)()
    email.clientHeight = fits ? 1800 : 1200
    await flush()
    const container = findNodes(root, 'div').find((node) => String(node.props.class).includes('min-h-60'))!
    expect(container.props.style).toMatchObject({ minHeight: 'max(15rem, 1800px)' })
    expect(email.style.overflowY).toBe(overflow)
    expect(frame.style.height).toBe('')

    const [, click] = email.ownerDocument.addEventListener.mock.calls.find(([name]) => name === 'click')!

    /**
     * Click a link with this address and tell whether following it was prevented.
     */
    const isPrevented = (href: string) => {
      const preventDefault = vi.fn()
      click({ preventDefault, target: { closest: () => ({ getAttribute: () => href }) } })
      return preventDefault.mock.calls.length > 0
    }
    expect(isPrevented('https://example.test/')).toBe(true)
    expect(isPrevented('#section')).toBe(false)
    app.unmount()
  })

  it('ignores stale show completions and falls back to the iframe on a current native error', async () => {
    let resolveOld!: () => void
    vi.mocked(bridge.show).mockImplementationOnce(() => new Promise<void>((resolve) => { resolveOld = resolve }))
    installEnvironment(true)
    const inspectable = vi.fn()
    const app = mountPreview({ document: '<p>first</p>', messageIdentifier: 'first', onInspectable: inspectable })
    await nextTick()
    const component = app._instance!
    component.props.document = '<p>second</p>'
    component.props.messageIdentifier = 'second'
    await flush()
    resolveOld()
    await flush()
    expect(inspectable).toHaveBeenLastCalledWith(true)
    expect(vi.mocked(bridge.show).mock.calls.map(([input]) => input.html)).toEqual(['<p>first</p>', '<p>second</p>', '<p>second</p>'])

    vi.mocked(bridge.layout).mockRejectedValueOnce(new Error('native view failed'))
    const frame = findNodes(root, 'iframe')[0]
    const runFrame = [...frames.values()][0]
    runFrame?.(0)
    await flush()
    expect(frame.props.style).toMatchObject({ visibility: 'visible' })
    expect(inspectable).toHaveBeenLastCalledWith(false)
    expect(findNodes(root, 'p').some((node) => node.props.role === 'status')).toBe(true)
    app.unmount()
  })

  it('keeps a close request when the earlier native open acknowledgement arrives late', async () => {
    installEnvironment(true)
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'toggle' })
    await flush()
    setInspecting(app, true)
    await flush()
    expect(bridge.inspect).toHaveBeenLastCalledWith(expect.objectContaining({ open: true }))
    let finishLayout!: () => void
    vi.mocked(bridge.layout).mockImplementationOnce(() => new Promise<void>((resolve) => { finishLayout = resolve }))
    setInspecting(app, false)
    await flush()
    const identifier = vi.mocked(bridge.show).mock.calls[0][0].id
    vi.mocked(bridge.subscribe).mock.calls[0][0]({ id: identifier, open: true })
    finishLayout()
    await flush()
    expect(bridge.inspect).toHaveBeenLastCalledWith({ id: identifier, open: false, placement: 'window' })
    app.unmount()
  })

  it('shows the part of the inspected email in sight and scrolls the panel from inside it', async () => {
    installEnvironment(true)
    bridge.subscribeScroll = vi.fn(() => vi.fn())
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'scroll' })
    await flush()
    const region = findNodes(root, 'div').find((node) => String(node.props.class).includes('absolute inset-0'))!
    const scrollBy = vi.fn()
    const panel = {
      parentElement: null, clientLeft: 0, clientTop: 0, clientWidth: 600, clientHeight: 300, scrollBy,
      getBoundingClientRect: () => ({ x: 0, y: 100, width: 600, height: 300 })
    }
    Object.assign(region, {
      parentElement: panel,
      getBoundingClientRect: () => ({ x: 0, y: -50, width: 500, height: 2000 }),
      getClientRects: () => [{}]
    })
    vi.stubGlobal('getComputedStyle', (element: { scrollBy?: unknown }) => ({ visibility: 'visible', display: 'block', overflowX: 'visible', overflowY: element.scrollBy ? 'auto' : 'visible' }))
    setInspecting(app, true)
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ preview: { x: 0, y: 100, width: 500, height: 300 }, offset: 150 }))

    const identifier = vi.mocked(bridge.show).mock.calls[0][0].id
    const listener = vi.mocked(bridge.subscribeScroll).mock.calls[0][0]
    listener({ id: 'stale', distance: 40 })
    expect(scrollBy).not.toHaveBeenCalled()
    listener({ id: identifier, distance: 40 })
    expect(scrollBy).toHaveBeenCalledWith({ top: 40, behavior: 'instant' })
    app.unmount()
  })

  it('keeps room for a docked inspector, moves an open one and recalls only its own window', async () => {
    installEnvironment(true)
    const ready = vi.fn()
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'dock', onInspectorReady: ready })
    await flush()
    const identifier = vi.mocked(bridge.show).mock.calls[0][0].id
    const { revealInspector } = app._instance!.exposed as { revealInspector: () => void }
    revealInspector()
    expect(bridge.reveal).not.toHaveBeenCalled()
    setInspecting(app, true)
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ devtools: null }))
    revealInspector()
    expect(bridge.reveal).toHaveBeenCalledExactlyOnceWith(identifier)

    app._instance!.props.dock = { parentElement: null, getBoundingClientRect: () => ({ x: 0, y: 600, width: 500, height: 200 }), getClientRects: () => [{}] }
    app._instance!.props.docked = true
    await flush()
    expect(bridge.layout).toHaveBeenLastCalledWith(expect.objectContaining({ devtools: { x: 0, y: 600, width: 500, height: 200 } }))
    expect(bridge.inspect).toHaveBeenLastCalledWith({ id: identifier, open: true, placement: 'docked' })
    vi.mocked(bridge.subscribe).mock.calls[0][0]({ id: identifier, open: true, ready: true })
    expect(ready).toHaveBeenLastCalledWith(true)
    revealInspector()
    expect(bridge.reveal).toHaveBeenCalledTimes(1)
    app.unmount()
  })

  it('discards a pending open operation after a newer toggle closes the inspector', async () => {
    installEnvironment(true)
    const app = mountPreview({ document: '<p>email</p>', messageIdentifier: 'rapid' })
    await flush()
    let finishLayout!: () => void
    vi.mocked(bridge.layout).mockImplementationOnce(() => new Promise<void>((resolve) => { finishLayout = resolve }))
    setInspecting(app, true)
    await flush()
    setInspecting(app, false)
    await flush()
    finishLayout()
    await flush()
    expect(bridge.inspect).toHaveBeenCalledTimes(1)
    expect(bridge.inspect).toHaveBeenCalledWith(expect.objectContaining({ open: false }))
    app.unmount()
  })

  it('describes a hovered or focused checked link by reading a script-free same-origin preview from outside', async () => {
    vi.useFakeTimers()
    hoverCards.length = 0
    const broken: LinkCheckResult = {
      url: 'https://example.test/missing', outcome: 'broken', statusCode: 404, statusText: 'Not Found', finalUrl: null,
      redirects: 0, errorKind: null, errorMessage: null, checkedAt: 1_700_000_000
    }
    const app = mountPreview({
      document: '<a href="https://example.test/missing#top">Missing</a>', messageIdentifier: 'links',
      linkResults: new Map([[broken.url, broken]]), now: 1_700_000_120_000
    })
    await flush()
    const iframe = findNodes(root, 'iframe')[0]
    expect(iframe.props.sandbox).toBe('allow-same-origin')

    /**
     * Model an anchor inside the preview document at a fixed position.
     */
    const anchor = (href: string) => {
      const element: Record<string, unknown> = {
        getAttribute: () => href,
        matches: () => true,
        getBoundingClientRect: () => ({ x: 10, y: 20, width: 50, height: 12 })
      }
      element.closest = () => element
      return element
    }
    let hovered: unknown[] = [anchor('https://example.test/missing#top')]
    let active: unknown = null
    Object.assign(iframe, {
      clientLeft: 1, clientTop: 1,
      contentDocument: { querySelectorAll: () => hovered, get activeElement() { return active } },
      getBoundingClientRect: () => ({ x: 100, y: 200, width: 500, height: 420, bottom: 620 })
    })
    await vi.advanceTimersByTimeAsync(100)
    expect(hoverCards.at(-1)!.description).toBeNull()
    await vi.advanceTimersByTimeAsync(300)
    expect(hoverCards.at(-1)!.description).toMatchObject({ tone: 'destructive', title: 'Broken link', status: 'HTTP 404 — Not Found', checked: 'Checked 2 minutes ago' })
    expect(hoverCards.at(-1)!.anchor).toEqual({ x: 111, y: 221, width: 50, height: 12 })

    hovered = [anchor('https://unchecked.example.test/')]
    await vi.advanceTimersByTimeAsync(100)
    expect(hoverCards.at(-1)!.description).toBeNull()

    hovered = []
    active = anchor('https://example.test/missing')
    vi.stubGlobal('document', { hidden: false, activeElement: iframe, querySelectorAll: vi.fn(() => []), addEventListener: vi.fn(), removeEventListener: vi.fn() })
    await vi.advanceTimersByTimeAsync(400)
    expect(hoverCards.at(-1)!.description).toMatchObject({ title: 'Broken link' })
    app.unmount()
    vi.useRealTimers()
  })

  it('describes links targeted in the native preview through the host without touching the email', async () => {
    installEnvironment(true)
    bridge.subscribeLinks = vi.fn(() => vi.fn())
    bridge.linkPopover = vi.fn(async () => undefined)
    const healthy: LinkCheckResult = {
      url: 'https://example.test/', outcome: 'healthy', statusCode: 200, statusText: 'OK', finalUrl: 'https://www.example.test/',
      redirects: 1, errorKind: null, errorMessage: null, checkedAt: 1_700_000_000
    }
    const app = mountPreview({ document: '<a href="https://example.test">Home</a>', messageIdentifier: 'native-links', linkResults: new Map([[healthy.url, healthy]]), now: 1_700_000_000_000 })
    await flush()
    const id = vi.mocked(bridge.show).mock.calls[0][0].id
    const listener = vi.mocked(bridge.subscribeLinks).mock.calls[0][0]
    listener({ id, url: 'https://EXAMPLE.test#hero' })
    expect(bridge.linkPopover).toHaveBeenLastCalledWith({
      id,
      popover: expect.objectContaining({ tone: 'success', title: 'Healthy link', status: 'HTTP 200 — OK', destination: 'Redirected once to https://www.example.test/' })
    })
    listener({ id, url: 'https://unchecked.example.test/' })
    expect(bridge.linkPopover).toHaveBeenLastCalledWith({ id, popover: null })
    listener({ id, url: null })
    expect(bridge.linkPopover).toHaveBeenLastCalledWith({ id, popover: null })
    listener({ id: 'stale', url: 'https://example.test/' })
    expect(bridge.linkPopover).toHaveBeenCalledTimes(3)
    app.unmount()
  })
})
