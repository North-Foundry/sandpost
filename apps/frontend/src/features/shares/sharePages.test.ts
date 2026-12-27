import * as VueRuntime from 'vue'
import { transpile, ScriptTarget, ModuleKind } from 'typescript'
import { createRenderer, defineComponent, h, nextTick, ssrContextKey, type Component } from 'vue'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { MessageDetail, MessageShareSummary, SandpostClient } from '@/api/contracts'
import { i18n } from '@/i18n'

const harness = vi.hoisted(() => ({ client: {} as SandpostClient, copied: [] as string[], owner: true }))
const { primitive, primitives } = vi.hoisted(() => {

  /**
 * Create a component stand-in that renders its slot as the requested host tag.
 */
  const primitive = (tag: string) => defineComponent({

    /**
 * Render this component stand-in with the props and slots needed by the page test.
 */
    setup: (_, { attrs, slots }) => () => h(tag, attrs, slots.default?.())
  })
  return {
    primitive,

    /**
 * Build named stand-ins for each whitespace-separated UI primitive.
 */
    primitives: (names: string) => Object.fromEntries(names.split(' ').map((name) => [name, primitive(name)]))
  }
})
vi.mock('@/runtime/client', () => ({
  /**
   * Expose the client double configured by each test.
   */
  useSandpostClient: () => harness.client
}))
vi.mock('@/runtime/clipboard', () => ({
  /**
   * Record what would reach the clipboard.
   */
  copyText: async (text: string) => { harness.copied.push(text) }
}))
vi.mock('@/features/shell/workspace', () => ({
  /**
   * Expose the signed-in user and the public address.
   */
  useWorkspace: () => ({
    user: { value: { id: 'me' } }, canAdminister: { value: harness.owner },
    messageSharing: { value: { enabled: true, publicUrl: 'https://mail.example.test' } }
  })
}))
vi.mock('vue-router', () => ({
  /**
   * Open the public page of one link.
   */
  useRoute: () => ({ params: { token: 'token' } })
}))
vi.mock('@/composables/useTheme', () => ({
  /**
   * Show a light theme that can change mode.
   */
  useTheme: () => ({ darkMode: { value: false }, theme: { value: {} }, toggleMode: vi.fn() })
}))
vi.mock('@north-foundry/web-ui/alert', () => primitives('Alert AlertAction AlertDescription AlertTitle'))
vi.mock('@north-foundry/web-ui/badge', () => primitives('Badge'))
vi.mock('@north-foundry/web-ui/button', () => ({ Button: primitive('button') }))
vi.mock('@north-foundry/web-ui/dropdown-menu', () => primitives('DropdownMenu DropdownMenuContent DropdownMenuItem DropdownMenuSeparator DropdownMenuTrigger'))
vi.mock('@north-foundry/web-ui/empty', () => primitives('Empty EmptyContent EmptyDescription EmptyHeader EmptyMedia EmptyTitle'))
vi.mock('@north-foundry/web-ui/item', () => primitives('Item ItemActions ItemContent ItemDescription ItemGroup ItemMedia ItemTitle'))
vi.mock('@north-foundry/web-ui/skeleton', () => primitives('Skeleton'))
vi.mock('@north-foundry/web-ui/spinner', () => primitives('Spinner'))
vi.mock('@north-foundry/web-ui/table', () => primitives('Table TableBody TableCell TableHead TableHeader TableRow TableRowHeader'))
vi.mock('@north-foundry/web-ui/tabs', () => primitives('Tabs TabsContent TabsList TabsTrigger'))
vi.mock('@/components/BrandMark.vue', () => ({ default: primitive('brand') }))
vi.mock('@/features/mail/HtmlMessagePreview.vue', () => ({ default: primitive('preview') }))
vi.mock('@north-foundry/web-ui/dialog', () => primitives('DialogBody DialogFooter'))
vi.mock('@north-foundry/web-ui/field', () => primitives('Field FieldDescription FieldError FieldLabel'))
vi.mock('@north-foundry/web-ui/input-group', () => primitives('InputGroup InputGroupInput'))
vi.mock('@/components/BusyDialog.vue', () => ({ default: primitive('busy-dialog') }))
vi.mock('./RevokeShareDialog.vue', () => ({ default: primitive('revoke') }))

import ShareDialog from './ShareDialog.vue'
import dialogSource from './ShareDialog.vue?raw'
import SharedMessagesPage from './SharedMessagesPage.vue'
import listSource from './SharedMessagesPage.vue?raw'
import SharedMessagePage from './SharedMessagePage.vue'
import publicSource from './SharedMessagePage.vue?raw'

/**
 * Compile client templates for the lightweight renderer used by these Node tests.
 */
function attachRender(component: Component, source: string): void {
  const descriptor = parse(source).descriptor
  const compiled = compileTemplate({
    source: descriptor.template!.content, filename: 'test.vue', id: 'shares-page',
    compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'shares-page' }).bindings }
  })
  const render = new Function('VueRuntime', transpile(compiled.code, { target: ScriptTarget.ES2022, module: ModuleKind.ESNext })
    .replace(/^import \{([\s\S]*?)\} from "vue"\s*;?\s*/m, (_, bindings: string) => `const {${bindings.replace(/\s+as\s+/g, ': ')}} = VueRuntime;`)
    .replace('export function render', 'return function render'))(VueRuntime)
  Object.assign(component, { render })
}
for (const [component, source] of [[ShareDialog, dialogSource], [SharedMessagesPage, listSource], [SharedMessagePage, publicSource]] as const) attachRender(component, source)

interface HostNode { type: string, props: Record<string, any>, children: HostNode[], parent: HostNode | null, text?: string }

/**
 * Create one renderer node without depending on a DOM implementation.
 */
function node(type: string, text?: string): HostNode { return { type, text, props: {}, children: [], parent: null } }
const renderer = createRenderer<HostNode, HostNode>({

  /**
   * Create inspectable host elements for the page renderer.
   */
  createElement: (type) => node(type),

  /**
   * Create inspectable text nodes for rendered content.
   */
  createText: (text) => node('#text', text),

  /**
   * Preserve inactive Vue branches as inspectable comment nodes.
   */
  createComment: (text) => node('#comment', text),

  /**
   * Replace the content stored in a text node.
   */
  setText: (item, text) => { item.text = text },

  /**
   * Replace element text and clear its previous child nodes.
   */
  setElementText: (item, text) => { item.text = text; item.children = [] },

  /**
   * Record patched attributes and event handlers for test assertions.
   */
  patchProp: (item, key, _old, value) => { item.props[key] = value },

  /**
   * Move a node before its anchor, detaching it from any previous parent.
   */
  insert: (item, parent, anchor) => {
    if (item.parent) item.parent.children.splice(item.parent.children.indexOf(item), 1)
    const index = anchor ? parent.children.indexOf(anchor) : -1
    parent.children.splice(index < 0 ? parent.children.length : index, 0, item); item.parent = parent
  },

  /**
   * Remove a node from its current parent and clear its parent reference.
   */
  remove: (item) => { item.parent?.children.splice(item.parent.children.indexOf(item), 1); item.parent = null },

  /**
   * Return the host node's parent for renderer traversal.
   */
  parentNode: (item) => item.parent,

  /**
   * Return the next sibling in the current parent's child list.
   */
  nextSibling: (item) => item.parent?.children[item.parent.children.indexOf(item) + 1] ?? null,

  /**
   * Insert compiled static markup as one inspectable child node.
   */
  insertStaticContent: (text, parent) => { const item = node('#static', text); item.parent = parent; parent.children.push(item); return [item, item] }
})
let root: HostNode
let unmount: (() => void) | undefined

/**
 * Read all text in a rendered subtree, excluding inactive branches.
 */
function text(item: HostNode = root): string { return item.type === '#comment' ? '' : (item.text ?? '') + item.children.map((child) => text(child)).join('') }

/**
 * Locate one element by its properties or text.
 */
function find(predicate: (item: HostNode) => boolean, item: HostNode = root): HostNode | undefined {
  if (predicate(item)) return item
  for (const child of item.children) { const found = find(predicate, child); if (found) return found }
}

/**
 * Flush chained client promises and Vue updates.
 */
async function flush(): Promise<void> { for (let index = 0; index < 8; index += 1) { await Promise.resolve(); await nextTick() } }

/**
 * Mount a page against the lightweight renderer and wait for its data.
 */
async function mount(page: Component, props?: Record<string, unknown>): Promise<void> {
  root = node('root')
  const app = renderer.createApp(page, props)
  app.use(i18n)
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  unmount = () => app.unmount()
  await flush()
}

const share: MessageShareSummary = {
  id: 'share', token: 'token', messageId: 'message', ownerId: 'me', ownerName: 'Me', createdAt: 1, subject: 'Order',
  from: ['shop@example.test'], deletedFromMailbox: true
}
const detail: MessageDetail = {
  id: 'message', subject: 'Order', from: ['shop@example.test'], to: ['me@example.test'], cc: [], receivedAt: 1,
  text: 'Thanks', html: '<b>Thanks</b>', htmlGenerated: false, inlineAttachments: new Map(), headers: { subject: ['Order'] },
  attachments: [{ filename: 'receipt.pdf', contentType: 'application/pdf', size: 10 }]
}

beforeEach(() => {
  vi.stubGlobal('window', { location: { origin: 'http://localhost:8025' } })
  harness.copied = []
  harness.owner = true
  harness.client = {
    shares: {
      list: vi.fn(async () => [share, { ...share, id: 'other', token: 'second', ownerId: 'marta', ownerName: 'Marta', deletedFromMailbox: false }]),
      open: vi.fn(async () => detail)
    }
  } as unknown as SandpostClient
})
afterEach(() => {
  unmount?.()
  unmount = undefined
  vi.unstubAllGlobals()
})

describe('shared emails', () => {
  it('lists links with their owner and state, copies them and forgets a revoked one', async () => {
    await mount(SharedMessagesPage)
    expect(text()).toContain('Deleted from mail')
    expect(text()).toContain('Marta')
    expect(find((item) => item.type === 'a')!.props.href).toBe('https://mail.example.test/s/token')
    find((item) => item.props['aria-label'] === 'Copy the link of Order')!.props.onClick()
    await flush()
    expect(harness.copied).toEqual(['https://mail.example.test/s/token'])

    find((item) => item.type === 'revoke')!.props.onRevoked('share')
    await flush()
    expect(text()).not.toContain('Deleted from mail')
  })

  it('shows whose link it is only to Owners', async () => {
    harness.owner = false
    await mount(SharedMessagesPage)
    expect(text()).not.toContain('Shared by')
  })
})

describe('share dialog', () => {
  const props = { open: true, userId: 'me', message: { id: 'message', subject: 'Order' }, sharing: { enabled: true, publicUrl: 'https://mail.example.test' } }

  it('shares only when asked to, not by opening', async () => {
    const create = vi.fn(async () => share)
    // An Owner's list also holds other people's links to the same message.
    Object.assign(harness.client.shares!, { create, list: vi.fn(async () => [{ ...share, ownerId: 'marta' }]) })
    await mount(ShareDialog, props)
    expect(create).not.toHaveBeenCalled()
    expect(find((item) => item.props.id === 'share-link')).toBeUndefined()

    find((item) => item.type === 'button' && text(item).includes('Create link'))!.props.onClick()
    await flush()
    expect(create).toHaveBeenCalledExactlyOnceWith('message')
    expect(find((item) => item.props.id === 'share-link')!.props['model-value']).toBe('https://mail.example.test/s/token')
  })

  it('shows the link of a message already shared', async () => {
    const create = vi.fn()
    Object.assign(harness.client.shares!, { create })
    await mount(ShareDialog, props)
    expect(find((item) => item.props.id === 'share-link')).toBeDefined()
    expect(text()).not.toContain('Create link')
    expect(create).not.toHaveBeenCalled()
  })
})

describe('public page', () => {
  it('shows the message with every way to inspect it', async () => {
    await mount(SharedMessagePage)
    expect(harness.client.shares!.open).toHaveBeenCalledWith('token')
    expect(text()).toContain('receipt.pdf')
    expect(find((item) => item.type === 'preview')!.props.document).toContain('<b>Thanks</b>')
    expect(find((item) => item.type === 'brand')).toBeDefined()
  })

  it('tells a link that does not exist from a server that does not answer', async () => {
    harness.client.shares!.open = vi.fn(async () => { throw Object.assign(new Error('missing'), { status: 404 }) })
    await mount(SharedMessagePage)
    expect(text()).toContain('This email is no longer available')
    unmount?.()

    harness.client.shares!.open = vi.fn(async () => { throw new Error('offline') })
    await mount(SharedMessagePage)
    expect(text()).not.toContain('This email is no longer available')
    expect(text()).toContain('Try again')
  })

  it('never opens a link where sharing is not offered, as in the desktop app', async () => {
    harness.client = {} as SandpostClient
    await mount(SharedMessagePage)
    expect(text()).toContain('This email is no longer available')
  })
})
