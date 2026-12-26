import * as VueRuntime from 'vue'
import { transpile, ScriptTarget, ModuleKind } from 'typescript'
import { createRenderer, defineComponent, h, nextTick, ssrContextKey, type Component } from 'vue'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AccessToken, AccessTokenInput, SandpostClient } from '@/api/contracts'
import { i18n } from '@/i18n'

const harness = vi.hoisted(() => ({ client: {} as SandpostClient, role: 'member', copied: [] as string[] }))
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
    primitives: (names: string) => Object.fromEntries(names.split(' ').map((name) => [name, primitive(name)])),
  }
})
vi.mock('@/runtime/client', () => ({
  /**
   * Expose the client double configured by each test.
   */
  useSandpostClient: () => harness.client,
}))
vi.mock('@/runtime/clipboard', () => ({
  /**
   * Record what would reach the clipboard.
   */
  copyText: async (text: string) => { harness.copied.push(text) },
}))
vi.mock('@/runtime/menuCommands', () => ({ useMenuModal: vi.fn() }))
vi.mock('@/features/shell/workspace', () => ({
  /**
   * Expose the signed-in user's role.
   */
  useWorkspace: () => ({ user: { value: { role: harness.role } } }),
}))
vi.mock('@north-foundry/web-ui/alert', () => primitives('Alert AlertAction AlertDescription AlertTitle'))
vi.mock('@north-foundry/web-ui/badge', () => primitives('Badge'))
vi.mock('@north-foundry/web-ui/button', () => ({ Button: primitive('button') }))
vi.mock('@north-foundry/web-ui/checkbox', () => ({ Checkbox: primitive('input') }))
vi.mock('@north-foundry/web-ui/dialog', () => primitives('Dialog DialogBody DialogContent DialogDescription DialogFooter DialogHeader DialogTitle'))
vi.mock('@north-foundry/web-ui/dropdown-menu', () => primitives('DropdownMenu DropdownMenuContent DropdownMenuItem DropdownMenuTrigger'))
vi.mock('@north-foundry/web-ui/empty', () => primitives('Empty EmptyContent EmptyDescription EmptyHeader EmptyMedia EmptyTitle'))
vi.mock('@north-foundry/web-ui/field', () => primitives('Field FieldDescription FieldError FieldGroup FieldLabel'))
vi.mock('@north-foundry/web-ui/input', () => ({ Input: primitive('input') }))
vi.mock('@north-foundry/web-ui/input-group', () => primitives('InputGroup InputGroupAddon InputGroupButton InputGroupInput'))
vi.mock('@north-foundry/web-ui/skeleton', () => primitives('Skeleton'))
vi.mock('@north-foundry/web-ui/spinner', () => primitives('Spinner'))
vi.mock('@north-foundry/web-ui/table', () => primitives('Table TableBody TableCell TableHead TableHeader TableRow TableRowHeader'))
vi.mock('@/components/SelectField.vue', () => ({ default: primitive('select') }))
vi.mock('@/components/BusyDialog.vue', () => ({
  default: defineComponent({
    props: ['open', 'title', 'description', 'busy'],

    /**
   * Render dialog details and slot content while open; once closed, keep what would fade out as props.
   */
    setup: (props, { slots }) => () => props.open ? h('dialog', {}, [h('h2', props.title), h('p', props.description), slots.default?.()]) : h('closing', { title: props.title, content: slots.default?.() }),
  })
}))

import AccessTokensPage from './AccessTokensPage.vue'
import pageSource from './AccessTokensPage.vue?raw'
import CreateDialog from './AccessTokenCreateDialog.vue'
import createSource from './AccessTokenCreateDialog.vue?raw'
import SecretDialog from './AccessTokenSecretDialog.vue'
import secretSource from './AccessTokenSecretDialog.vue?raw'

/**
 * Compile client templates for the lightweight renderer used by these Node tests.
 */
function attachRender(component: Component, source: string): void {
  const descriptor = parse(source).descriptor
  const compiled = compileTemplate({
    source: descriptor.template!.content, filename: 'test.vue', id: 'access-token-page',
    compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'access-token-page' }).bindings },
  })
  const render = new Function('VueRuntime', transpile(compiled.code, { target: ScriptTarget.ES2022, module: ModuleKind.ESNext })
    .replace(/^import \{([\s\S]*?)\} from "vue"\s*;?\s*/m, (_, bindings: string) => `const {${bindings.replace(/\s+as\s+/g, ': ')}} = VueRuntime;`)
    .replace('export function render', 'return function render'))(VueRuntime)
  Object.assign(component, { render })
}
for (const [component, source] of [[AccessTokensPage, pageSource], [CreateDialog, createSource], [SecretDialog, secretSource]] as const) attachRender(component, source)

interface HostNode { type: string; props: Record<string, any>; children: HostNode[]; parent: HostNode | null; text?: string }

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
  insertStaticContent: (text, parent) => { const item = node('#static', text); item.parent = parent; parent.children.push(item); return [item, item] },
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
 * Return the named visible button.
 */
function button(label: string): HostNode { return find((item) => item.type === 'button' && text(item).trim() === label)! }

/**
 * Drive an input's real model handler.
 */
function fill(id: string, value: string): void { find((item) => item.props.id === id)!.props['onUpdate:modelValue'](value) }

/**
 * Submit the form containing one input, using Vue's real prevent modifier.
 */
function submit(inputId: string): void {
  find((item) => item.type === 'form' && Boolean(find((child) => child.props.id === inputId, item)))!.props.onSubmit({

    /**
     * Provide the event method expected by Vue form submission handling.
     */
    preventDefault() { }
  })
}

/**
 * Flush chained client promises and Vue updates.
 */
async function flush(): Promise<void> { for (let index = 0; index < 8; index += 1) { await Promise.resolve(); await nextTick() } }

/**
 * Mount the page template against the lightweight renderer and wait for its data.
 */
async function mount(): Promise<void> {
  root = node('root')
  const app = renderer.createApp(AccessTokensPage)
  app.use(i18n)
  app.provide(ssrContextKey, { modules: new Set() })
  app.mount(root)
  unmount = () => app.unmount()
  await flush()
}

const existing: AccessToken = { id: 'old', name: 'Old agent', permission: 'read', createdAt: 1, expiresAt: 2, lastUsedAt: null }
let tokens: AccessToken[]
let url: string | null
beforeEach(() => {
  tokens = [existing]
  url = 'http://127.0.0.1:8025/mcp'
  harness.role = 'member'
  harness.copied = []
  harness.client = {
    accessTokens: {
      server: vi.fn(async () => ({ enabled: Boolean(url), url })),
      list: vi.fn(async () => [...tokens]),
      create: vi.fn(async (input: AccessTokenInput) => ({
        accessToken: { id: 'new', name: input.name, permission: input.permission, createdAt: 3, expiresAt: null, lastUsedAt: null },
        secret: 'SANDPOST-once',
      })),
      delete: vi.fn(async () => { }),
    },
  } as unknown as SandpostClient
})
afterEach(() => unmount?.())

/**
 * Return the values offered by one select.
 */
function choices(id: string): string[] { return find((item) => item.props.id === id)!.props.options.map((option: { value: string }) => option.value) }

describe('access tokens page', () => {
  it('creates a token, shows its secret once with the client command, and forgets it', async () => {
    await mount()
    expect(text()).toContain('Old agent')
    expect(text()).toContain('Expired')
    button('Create token').props.onClick(); await flush()
    fill('access-token-name', ' Claude Code ')
    fill('access-token-permission', 'organize')
    fill('access-token-expiry', 'never'); await flush()
    submit('access-token-name'); await flush()
    expect(harness.client.accessTokens.create).toHaveBeenCalledWith({ name: 'Claude Code', permission: 'organize', expiresInDays: null })
    const command = 'claude mcp add --transport http sandpost http://127.0.0.1:8025/mcp --header "Authorization: Bearer SANDPOST-once"'
    expect(find((item) => item.props.id === 'access-token-secret')!.props['model-value']).toBe('SANDPOST-once')
    expect(find((item) => item.props.id === 'access-token-command')!.props['model-value']).toBe(command)
    find((item) => item.type === 'InputGroupButton' && item.props['aria-label'] === 'Copy Command for Claude Code')!.props.onClick(); await flush()
    button('Copy JSON configuration').props.onClick(); await flush()
    expect(harness.copied[0]).toBe(command)
    expect(JSON.parse(harness.copied[1]!).mcpServers.sandpost.headers.Authorization).toBe('Bearer SANDPOST-once')
    // The secret cannot be read again, so the dialog closes only once it is confirmed as saved.
    button('Done').props.onClick(); await flush()
    expect(find((item) => item.props.id === 'access-token-secret')).toBeDefined()
    fill('access-token-saved', true as unknown as string); await flush()
    button('Done').props.onClick(); await flush()
    expect(find((item) => item.props.id === 'access-token-secret')).toBeUndefined()
    expect(text()).toContain('Claude Code')
  })

  it('offers viewers only reading', async () => {
    harness.role = 'viewer'
    await mount()
    button('Create token').props.onClick(); await flush()
    expect(choices('access-token-permission')).toEqual(['read'])
    expect(text()).toContain('Your role can only read')
  })

  it('deletes a token only after confirmation and keeps it when that fails', async () => {
    await mount()
    find((item) => item.type === 'DropdownMenuItem')!.props.onSelect(); await flush()
    expect(harness.client.accessTokens.delete).not.toHaveBeenCalled()
    vi.mocked(harness.client.accessTokens.delete).mockRejectedValueOnce(new Error('offline'))
    button('Delete token').props.onClick(); await flush()
    expect(text()).toContain('Offline')
    button('Delete token').props.onClick(); await flush()
    expect(harness.client.accessTokens.delete).toHaveBeenLastCalledWith('old')
    expect(text()).toContain('No access tokens')
  })

  it('explains a disabled server and offers no command that could not work', async () => {
    url = null
    await mount()
    expect(text()).toContain('The MCP server is disabled')
    button('Create token').props.onClick(); await flush()
    fill('access-token-name', 'Agent'); await flush()
    submit('access-token-name'); await flush()
    expect(find((item) => item.props.id === 'access-token-secret')).toBeDefined()
    expect(find((item) => item.props.id === 'access-token-command')).toBeUndefined()
  })

  it('reports a failed load and retries', async () => {
    vi.mocked(harness.client.accessTokens.list).mockRejectedValueOnce(new Error('offline'))
    await mount()
    expect(text()).toContain('Offline')
    expect(button('Create token').props.disabled).toBe(true)
    button('Retry').props.onClick(); await flush()
    expect(text()).toContain('Old agent')
  })
})
