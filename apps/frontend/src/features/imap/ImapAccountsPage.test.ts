import * as VueRuntime from 'vue'
import { transpile, ScriptTarget, ModuleKind } from 'typescript'
import { createRenderer, defineComponent, h, nextTick, onMounted, ref, ssrContextKey, type Component } from 'vue'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ImapAccount, ImapAccountInput, ImapAccountMode, ImapAccountUpdate, ImapFolderInput, ImapLocalFolder, SandpostClient, SandpostEvent } from '@/api/contracts'
import { i18n } from '@/i18n'

const harness = vi.hoisted(() => ({ client: {} as SandpostClient, receive: null as null | ((event: SandpostEvent) => void), role: 'owner', route: { name: 'imap-account', params: { id: 'account-id' } } as { name: string; params: { id?: string } } }))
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
vi.mock('vue-router', async () => {
  const { reactive } = await import('vue')
  harness.route = reactive(harness.route)
  return {

  /**
 * Supply the reactive address that decides which account is being edited.
 */
  useRoute: () => harness.route,

  /**
 * Supply a router double that moves the reactive address.
 */
  useRouter: () => {

    /**
     * Apply a navigation to the shared address.
     */
    const navigate = (target: { name: string; params?: { id?: string } }) => { Object.assign(harness.route, { name: target.name, params: target.params ?? {} }) }
    return { push: navigate, replace: navigate }
  },
  RouterLink: primitive('a'),
  }
})
vi.mock('@/runtime/client', () => ({

  /**
 * Expose the client double configured by each account-page test.
 */
  useSandpostClient: () => harness.client,
}))
vi.mock('@/features/shell/workspace', () => ({

  /**
 * Expose the event-subscription contract used by the account page.
 */
  useWorkspace: () => ({
    listenerProblems: { value: [] },
    user: { value: { role: harness.role } },

    /**
 * Capture the page listener and clear it when the returned disposer runs.
 */
    onMailEvent: (receive: (event: SandpostEvent) => void) => { harness.receive = receive; return () => { harness.receive = null } },
  }),
}))
vi.mock('@north-foundry/web-ui/alert', () => primitives('Alert AlertAction AlertDescription AlertTitle'))
vi.mock('@north-foundry/web-ui/badge', () => primitives('Badge'))
vi.mock('@north-foundry/web-ui/button', () => ({ Button: primitive('button') }))
vi.mock('@north-foundry/web-ui/choice-card', () => primitives('ChoiceCard'))
vi.mock('@north-foundry/web-ui/collapsible', () => primitives('Collapsible CollapsibleContent CollapsibleTrigger'))
vi.mock('@north-foundry/web-ui/dialog', () => primitives('DialogBody DialogFooter'))
vi.mock('@north-foundry/web-ui/dropdown-menu', () => primitives('DropdownMenu DropdownMenuContent DropdownMenuGroup DropdownMenuItem DropdownMenuSeparator DropdownMenuTrigger'))
vi.mock('@north-foundry/web-ui/empty', () => primitives('Empty EmptyContent EmptyDescription EmptyHeader EmptyMedia EmptyTitle'))
vi.mock('@north-foundry/web-ui/field', () => primitives('Field FieldDescription FieldError FieldGroup FieldLabel FieldLegend FieldSet'))
vi.mock('@north-foundry/web-ui/input', () => ({ Input: primitive('input') }))
vi.mock('@north-foundry/web-ui/input-group', () => primitives('InputGroup InputGroupAddon InputGroupButton InputGroupInput'))
vi.mock('@north-foundry/web-ui/item', () => primitives('Item ItemActions ItemContent ItemDescription ItemGroup ItemMedia ItemTitle'))
vi.mock('@north-foundry/web-ui/radio-group', () => primitives('RadioGroup'))
vi.mock('@north-foundry/web-ui/separator', () => primitives('Separator'))
vi.mock('@north-foundry/web-ui/skeleton', () => primitives('Skeleton'))
vi.mock('@north-foundry/web-ui/spinner', () => primitives('Spinner'))
// Render every tab panel so assertions can reach controls on all account tabs.
vi.mock('@north-foundry/web-ui/table', () => primitives('Table TableBody TableCell TableHead TableHeader TableRow TableRowHeader'))
vi.mock('@north-foundry/web-ui/tabs', () => primitives('Tabs TabsContent TabsList TabsTrigger'))
vi.mock('@/components/BusyDialog.vue', () => ({
  default: defineComponent({
    props: ['open', 'title', 'description', 'busy'],

    /**
   * Render dialog details and slot content while open; once closed, keep what would fade out as props.
   */
    setup: (props, { slots }) => () => props.open ? h('dialog', {}, [h('h2', props.title), h('p', props.description), slots.default?.()]) : h('closing', { title: props.title, content: slots.default?.() }),
  })
}))
vi.mock('@/features/query/QueryEditor.vue', () => ({
  default: defineComponent({
    props: ['modelValue', 'valid'], emits: ['update:modelValue', 'update:valid'],

    /**
   * Mark the query stub valid after mounting and render its host marker.
   */
    setup: (_, { emit }) => { onMounted(() => emit('update:valid', true)); return () => h('query') },
  })
}))
vi.mock('@/features/imap/ImapCredentialsDialog.vue', () => ({ default: primitive('credentials') }))
vi.mock('@/features/imap/ImapServerNotice.vue', () => ({ default: primitive('server') }))
vi.mock('@/features/imap/ImapSetupInstructions.vue', () => ({ default: primitive('instructions') }))

import ImapAccountsPage from './ImapAccountsPage.vue'
import pageSource from './ImapAccountsPage.vue?raw'
import EditDialog from '@/features/imap/ImapAccountEditDialog.vue'
import editSource from '@/features/imap/ImapAccountEditDialog.vue?raw'
import CreateDialog from '@/features/imap/ImapAccountCreateDialog.vue'
import createSource from '@/features/imap/ImapAccountCreateDialog.vue?raw'
import FolderForm from '@/features/imap/ImapFolderForm.vue'
import folderSource from '@/features/imap/ImapFolderForm.vue?raw'
import AccountDialogs from '@/features/imap/ImapAccountDialogs.vue'
import dialogsSource from '@/features/imap/ImapAccountDialogs.vue?raw'

/**
 * Compile client templates for the lightweight renderer used by these Node tests.
 */
function attachRender(component: Component, source: string): void {
  const descriptor = parse(source).descriptor
  const compiled = compileTemplate({
    source: descriptor.template!.content, filename: 'test.vue', id: 'imap-page',
    compilerOptions: { bindingMetadata: compileScript(descriptor, { id: 'imap-page' }).bindings },
  })
  const render = new Function('VueRuntime', transpile(compiled.code, { target: ScriptTarget.ES2022, module: ModuleKind.ESNext })
    .replace(/^import \{([\s\S]*?)\} from "vue"\s*;?\s*/m, (_, bindings: string) => `const {${bindings.replace(/\s+as\s+/g, ': ')}} = VueRuntime;`)
    .replace('export function render', 'return function render'))(VueRuntime)
  Object.assign(component, { render })
}
for (const [component, source] of [[ImapAccountsPage, pageSource], [EditDialog, editSource], [CreateDialog, createSource], [FolderForm, folderSource], [AccountDialogs, dialogsSource]] as const) attachRender(component, source)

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
let account: ImapAccount
const server = { enabled: true, host: 'localhost', port: 1143, security: 'none' as const, listenAddress: '127.0.0.1:1143' }
const initialFolder: ImapLocalFolder = {
  id: 'smart-id', accountId: 'account-id', kind: 'smart', definitionId: null,
  name: 'Local query', filter: 'true', includeInInbox: true, createdAt: 1, updatedAt: 1
}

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
 * Find a dropdown menu item by its rendered text.
 */
function menuItem(label: string): HostNode { return find((item) => item.type === 'DropdownMenuItem' && text(item).trim() === label)! }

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
 * Mount the actual page template against the lightweight renderer.
 */
function mount(component: Component = ImapAccountsPage): void {
  root = node('root'); const app = renderer.createApp(component); app.use(i18n); app.provide(ssrContextKey, { modules: new Set() }); app.mount(root); unmount = () => app.unmount()
}

/**
 * Return only the folder state visible in the server's active mode.
 */
function details(): ImapAccount { return structuredClone({ ...account, folders: account.mode === 'independent' ? account.folders : [] }) }

beforeEach(() => {
  account = {
    id: 'account-id', ownerId: 'owner', name: 'Mail', username: 'mail', enabled: true, mode: 'mirror',
    createdAt: 1, updatedAt: 1, lastUsedAt: null, linkedViews: [], folders: [initialFolder], mailboxes: []
  }
  harness.client = {
    imap: {
      server: vi.fn(async () => server), list: vi.fn(async () => [details()]), get: vi.fn(async () => details()),
      update: vi.fn(async (_id: string, changes: ImapAccountUpdate) => { Object.assign(account, changes); return details() }),
      create: vi.fn(async (input: ImapAccountInput) => ({ account: { ...details(), mode: input.mode ?? 'mirror' }, password: 'issued-once', server })),
      folders: {
        create: vi.fn(async (_accountId: string, input: ImapFolderInput) => { const folder = { ...initialFolder, ...input, id: 'new-smart' }; account.folders.push(folder); return folder }),
        update: vi.fn(async (_accountId: string, id: string, input: ImapFolderInput) => { const folder = account.folders.find((candidate) => candidate.id === id)!; Object.assign(folder, input); return folder }),
        delete: vi.fn(async (_accountId: string, id: string) => { account.folders = account.folders.filter((folder) => folder.id !== id) }),
      },
    }
  } as unknown as SandpostClient
})
afterEach(() => { unmount?.(); harness.receive = null; harness.role = 'owner'; Object.assign(harness.route, { name: 'imap-account', params: { id: 'account-id' } }) })

/**
 * Show one tab of the edit dialog.
 */
async function openTab(tab: string): Promise<void> { find((item) => item.type === 'Tabs')!.props['onUpdate:modelValue'](tab); await flush() }

/**
 * Report whether the edit dialog is on screen.
 */
function editorOpen(): boolean { return Boolean(find((item) => item.type === 'Tabs')) }

describe('IMAP account mode UI', () => {
  it('opens the edit dialog from the row and the menu, through the address, and closes it back to the list', async () => {
    Object.assign(harness.route, { name: 'imap', params: {} })
    mount(); await flush()
    expect(editorOpen()).toBe(false)
    find((item) => item.type === 'TableRow' && Boolean(item.props.onClick))!.props.onClick(); await flush()
    expect(harness.route).toMatchObject({ name: 'imap-account', params: { id: 'account-id' } })
    expect(text()).toContain('Edit Mail')
    button('Cancel').props.onClick(); await flush()
    expect(harness.route.name).toBe('imap')
    expect(editorOpen()).toBe(false)
    menuItem('Edit').props.onSelect(); await flush()
    expect(editorOpen()).toBe(true)
  })

  it('keeps its content while the closed dialog fades out', async () => {
    mount(); await flush(); await openTab('connection')
    button('Cancel').props.onClick(); await flush()
    const closing = find((item) => item.type === 'closing' && item.props.title === 'Edit Mail')
    expect(closing?.props.content[0].type).not.toBe(VueRuntime.Comment)
    menuItem('Edit').props.onSelect(); await flush()
    expect(find((item) => item.type === 'Tabs')!.props.modelValue).toBe('general')
  })

  it('explains an address whose account is gone', async () => {
    harness.route.params.id = 'deleted-id'
    mount(); await flush()
    expect(editorOpen()).toBe(false)
    expect(text()).toContain('IMAP account not found')
  })

  it('shows viewers the account without any way to change it', async () => {
    harness.role = 'viewer'; account.mode = 'independent'
    mount(); await flush()
    expect(find((item) => item.props.id === 'imap-account-edit-name')!.props.disabled).toBe(true)
    expect(button('Save changes')).toBeUndefined()
    expect(button('Add Smart Folder')).toBeUndefined()
    expect(find((item) => item.type === 'DropdownMenuItem')).toBeUndefined()
    button('Close').props.onClick(); await flush()
    expect(editorOpen()).toBe(false)
  })

  it('saves explicit mode, preserves drafts across events, and gates Smart Folder editing', async () => {
    mount(); await flush()
    expect(button('Add Smart Folder')).toBeUndefined()
    const modes = find((item) => item.type === 'RadioGroup')!
    modes.props['onUpdate:modelValue']('independent'); await flush()
    harness.receive?.({ type: 'resync' }); await flush()
    expect(modes.props.modelValue).toBe('independent')
    expect(text()).toContain('Save the new mode to manage its folders')
    expect(text()).toContain('Reconnect them')
    submit('imap-account-edit-name'); await flush()
    expect(harness.client.imap.update).toHaveBeenCalledWith('account-id', { mode: 'independent' })
    expect(editorOpen()).toBe(false)
    menuItem('Edit').props.onSelect(); await flush()
    expect(button('Add Smart Folder')).toBeDefined()
    menuItem('Delete…').props.onSelect(); await flush()
    expect(text()).toContain('Independent retained history')
    expect(text()).toContain('permanently removed')
  })

  it('creates, edits and deletes Smart Folders inside the Mailboxes tab', async () => {
    account.mode = 'independent'
    mount(); await flush(); await openTab('mailboxes')
    button('Add Smart Folder').props.onClick(); await flush()
    expect(button('Save changes')).toBeUndefined()
    fill('imap-folder-name', 'Discarded'); button('Back to folders').props.onClick(); await flush()
    expect(harness.client.imap.folders.create).not.toHaveBeenCalled()
    button('Add Smart Folder').props.onClick(); await flush()
    fill('imap-folder-name', 'New local'); await flush()
    expect(button('Create folder').props).toMatchObject({ type: 'submit', form: 'imap-folder-form', disabled: false })
    submit('imap-folder-name'); await flush()
    expect(harness.client.imap.folders.create).toHaveBeenCalledWith('account-id', { name: 'New local', filter: '' })
    find((item) => item.type === 'Item' && text(item).startsWith('New local'))!.props.onClick(); await flush()
    fill('imap-folder-name', 'Changed local'); submit('imap-folder-name'); await flush()
    expect(harness.client.imap.folders.update).toHaveBeenCalledWith('account-id', 'new-smart', { name: 'Changed local', filter: '' })
    expect(button('Save changes')).toBeDefined()
    menuItem('Delete').props.onSelect(); await flush()
    button('Delete folder').props.onClick(); await flush()
    expect(harness.client.imap.folders.delete).toHaveBeenCalledWith('account-id', 'new-smart')
    expect(editorOpen()).toBe(true)
  })

  it('returns to an unfinished folder instead of closing when the account is saved', async () => {
    account.mode = 'independent'
    mount(); await flush(); await openTab('mailboxes')
    button('Add Smart Folder').props.onClick(); await flush()
    fill('imap-folder-name', 'Unfinished'); await openTab('general')
    fill('imap-account-edit-name', 'Office laptop'); await flush()
    button('Save changes').props.onClick(); await flush()
    expect(harness.client.imap.update).toHaveBeenCalledWith('account-id', { name: 'Office laptop' })
    expect(find((item) => item.type === 'Tabs')!.props.modelValue).toBe('mailboxes')
    expect(find((item) => item.props.id === 'imap-folder-name')!.props.modelValue).toBe('Unfinished')
  })

  it('stays open on General after a failed save from another tab', async () => {
    mount(); await flush()
    find((item) => item.type === 'RadioGroup')!.props['onUpdate:modelValue']('independent'); await openTab('connection')
    vi.mocked(harness.client.imap.update).mockRejectedValueOnce(new Error('Mode update failed'))
    button('Save changes').props.onClick(); await flush()
    expect(text()).toContain('Mode update failed')
    expect(find((item) => item.type === 'Tabs')!.props.modelValue).toBe('general')
    expect(button('Add Smart Folder')).toBeUndefined()
  })

  it.each(['mirror', 'independent'] as ImapAccountMode[])('creates %s credentials without view or exposure selection', async (mode) => {
    const open = ref(false)
    const created = vi.fn()
    mount(defineComponent({

      /**
       * Render this component stand-in with the props and slots needed by the page test.
       */
      setup: () => () => h(CreateDialog, {
        open: open.value,

        /**
         * Synchronize the dialog open model with the test ref.
         */
        'onUpdate:open': (value) => { open.value = value }, onCreated: created
      })
    }))
    open.value = true; await flush()
    expect(find((item) => item.type === 'RadioGroup')!.props.modelValue).toBe('mirror')
    find((item) => item.type === 'RadioGroup')!.props['onUpdate:modelValue'](mode); await flush()
    fill('imap-account-name', ' My client '); submit('imap-account-name'); await flush()
    expect(harness.client.imap.create).toHaveBeenCalledWith({ name: 'My client', username: null, mode })
    expect(created).toHaveBeenCalledOnce()
    expect(open.value).toBe(false)
  })
})
