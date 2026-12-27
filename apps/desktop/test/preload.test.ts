import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { test, vi } from 'vitest'
import { COVER_STYLE } from '../../frontend/src/features/splash/cover'

/**
 * Load a fresh preload over a recording stand-in for Electron.
 */
async function loadPreload(argv: string[] = []) {
  const invoked: [string, ...unknown[]][] = []
  const styles: string[] = []
  const ipc: EventEmitter & { invoke: (channel: string, ...values: unknown[]) => Promise<unknown> } = Object.assign(new EventEmitter(), {
    invoke: async (channel: string, ...values: unknown[]): Promise<unknown> => {
      invoked.push([channel, ...values])
      if (channel === 'sandpost:messages:raw') return Buffer.from([7, 8])
      if (channel === 'sandpost:messages:seen') return { changed: 1 }
      if (channel === 'sandpost:messages:copy') return { copied: 1 }
      if (channel === 'sandpost:messages:flags') return { changed: 1 }
      if (channel === 'sandpost:messages:attachment') return Buffer.from([0, 4, 255])
      if (channel === 'sandpost:events:subscribe') {
        ipc.emit('sandpost:event', {}, { type: 'message', id: 'm', seq: 2 })
        return
      }
      return []
    },
  })
  // Tests pass partial payloads on purpose, so the exposed API is left untyped.
  const exposed: Record<string, any> = {}
  const electron = {
    contextBridge: { exposeInMainWorld: (name: string, api: unknown) => { exposed[name] = api } },
    ipcRenderer: ipc,
    webFrame: { insertCSS: (style: string) => { styles.push(style) } },
  }
  const argumentsBefore = process.argv
  process.argv = argv
  vi.resetModules()
  vi.doMock('electron', () => electron)
  try { await import('../src/preload/preload') } finally { process.argv = argumentsBefore }
  return { api: exposed.sandpost, ipc, invoked, styles }
}

test('preload covers only the first window, and not when it is reloaded', async () => {
  const navigation = vi.spyOn(performance, 'getEntriesByType')
  navigation.mockReturnValue([{ type: 'navigate' } as PerformanceNavigationTiming])
  assert.deepEqual((await loadPreload()).styles, [])
  assert.deepEqual((await loadPreload(['--sandpost-first-window'])).styles, [COVER_STYLE])
  navigation.mockReturnValue([{ type: 'reload' } as PerformanceNavigationTiming])
  assert.deepEqual((await loadPreload(['--sandpost-first-window'])).styles, [])
  navigation.mockRestore()
})

test('preload exposes narrow immutable APIs and orders ready after subscribe acknowledgement', async () => {
  const { api, ipc, invoked } = await loadPreload()
  assert.deepEqual(Object.keys(api).sort(), ['accessTokens', 'admin', 'background', 'clipboard', 'events', 'firstWindow', 'folders', 'imap', 'inboxes', 'instanceStatus', 'listenerProblems', 'login', 'logout', 'logs', 'menu', 'messages', 'personas', 'preview', 'runtime', 'session', 'setup', 'titleBar', 'trash', 'views', 'window'])
  assert.equal(Object.isFrozen(api), true)
  for (const namespace of [api.admin, api.admin.scopes, api.admin.smtp, api.admin.users]) {
    assert.equal('endpoints' in api.admin || 'members' in api.admin, false)
    assert.equal(Object.isFrozen(namespace), true)
  }
  assert.equal(Object.isFrozen(api.inboxes), true)
  assert.equal(Object.isFrozen(api.messages), true)
  assert.equal(Object.isFrozen(api.views), true)
  assert.equal(Object.isFrozen(api.folders), true)
  assert.equal(Object.isFrozen(api.trash), true)
  assert.equal(Object.isFrozen(api.accessTokens), true)
  assert.equal(Object.isFrozen(api.imap), true)
  assert.equal(Object.isFrozen(api.imap.folders), true)
  assert.equal(Object.isFrozen(api.personas), true)
  assert.equal('invoke' in api || 'invoke' in api.imap, false)
  assert.equal(api.runtime, 'electron')
  assert.equal(api.titleBar, 'native')
  assert.equal((await loadPreload(['--sandpost-title-bar=inset'])).api.titleBar, 'inset')
  assert.equal(api.firstWindow, false)
  assert.equal((await loadPreload(['--sandpost-first-window'])).api.firstWindow, true)
  await api.instanceStatus()
  await api.setup({ bootstrapSecret: 'secret', name: 'Owner', email: 'owner@example.test', password: 'pass' })
  await api.login({ email: 'owner@example.test', password: 'pass' })
  await api.session()
  await api.logout()
  await api.inboxes.list()
  await api.inboxes.create('QA', 'qa+tag@example.test')
  await api.views.list()
  await api.views.save({ identifier: 'view-id' })
  await api.views.delete('view-id')
  await api.folders.list()
  await api.folders.create({ name: 'Review', exposedAccounts: ['account-id'] })
  await api.folders.update('folder-id', { name: 'Review', exposedAccounts: [] })
  await api.folders.listMessages('folder-id', { before: 4, limit: 3 })
  await api.folders.delete('folder-id')
  await api.messages.list({ inboxId: 'inbox-id', before: 4, limit: 2 })
  await api.messages.search('term', 9, 3)
  assert.deepEqual([...await api.messages.getRaw('id')], [7, 8])
  assert.deepEqual(await api.messages.htmlCheck('id'), [])
  await api.messages.spamEngines('id')
  await api.messages.spamCheck('id', 'engine')
  await api.messages.linkCheck('id')
  await api.messages.linkCheckStart('id')
  await api.messages.checkLinks({ identifiers: ['message-id'] })
  assert.deepEqual([...await api.messages.getAttachment('id', 1)], [0, 4, 255])
  await api.messages.delete('id')
  await api.messages.move({ identifiers: ['message-id'], folderIdentifier: null })
  await api.messages.copy({ identifiers: ['message-id'], folderIdentifier: null })
  await api.messages.trash({ identifiers: ['message-id'] })
  assert.deepEqual(await api.messages.setSeen({ identifiers: ['message-id'], seen: true }), { changed: 1 })
  assert.deepEqual(await api.messages.setFlags({ identifiers: ['message-id'], operation: 'add', flags: { flagged: true } }), { changed: 1 })
  await api.trash.listMessages({ before: 4, limit: 3 })
  await api.trash.empty()
  await api.admin.scopes.assign('scope-id', 'user-id')
  await api.admin.validateQuery('subject == "x"')
  await api.admin.smtp.create({ name: 'Staging' })
  await api.admin.smtp.update('access-id', { enabled: false })
  assert.equal('saveServer' in api.admin.smtp, false)
  await api.imap.server()
  await api.imap.list()
  await api.imap.create({ name: 'Apple Mail' })
  await api.imap.update('account-id', { enabled: false, mode: 'independent' })
  await api.imap.regenerate('account-id')
  await api.imap.restore('account-id')
  await api.imap.folders.update('account-id', 'folder-id', { name: 'Signups', filter: '' })
  await api.imap.folders.delete('account-id', 'folder-id')
  const events: any[] = []
  const stop = await api.events.subscribe((event: any) => events.push(event))
  const secondEvents: any[] = []
  const stopSecond = await api.events.subscribe((event: any) => secondEvents.push(event))
  const plain = (items: any) => JSON.parse(JSON.stringify(items))
  assert.deepEqual(plain(events), [{ type: 'ready' }, { type: 'message', id: 'm', seq: 2 }])
  assert.deepEqual(plain(secondEvents), [{ type: 'ready' }])
  stop()
  ipc.emit('sandpost:event', {}, { type: 'resync' })
  assert.deepEqual(plain(secondEvents.at(-1)), { type: 'resync' })
  stopSecond()
  assert.equal(ipc.listenerCount('sandpost:event'), 0)
  assert.deepEqual(invoked.map(([channel]) => channel), [
    'sandpost:instance-status', 'sandpost:setup', 'sandpost:login', 'sandpost:session', 'sandpost:logout',
    'sandpost:inboxes:list', 'sandpost:inboxes:create', 'sandpost:views:list', 'sandpost:views:save', 'sandpost:views:delete',
    'sandpost:folders:list', 'sandpost:folders:create', 'sandpost:folders:update', 'sandpost:folders:messages', 'sandpost:folders:delete',
    'sandpost:messages:list',
    'sandpost:messages:search', 'sandpost:messages:raw', 'sandpost:messages:html-check', 'sandpost:messages:spam-engines', 'sandpost:messages:spam-check',
    'sandpost:messages:link-check', 'sandpost:messages:link-check:start', 'sandpost:messages:check-links', 'sandpost:messages:attachment',
    'sandpost:messages:delete', 'sandpost:messages:move', 'sandpost:messages:copy', 'sandpost:messages:trash', 'sandpost:messages:seen', 'sandpost:messages:flags', 'sandpost:trash:messages', 'sandpost:trash:empty',
    'sandpost:admin:scopes:assign', 'sandpost:admin:query:validate',
    'sandpost:admin:smtp:accesses:create', 'sandpost:admin:smtp:accesses:update',
    'sandpost:imap:server', 'sandpost:imap:accounts:list', 'sandpost:imap:accounts:create', 'sandpost:imap:accounts:update',
    'sandpost:imap:accounts:regenerate', 'sandpost:imap:accounts:restore', 'sandpost:imap:folders:update', 'sandpost:imap:folders:delete',
    'sandpost:events:subscribe', 'sandpost:events:unsubscribe',
  ])
  assert.deepEqual(invoked[6], ['sandpost:inboxes:create', 'QA', 'qa+tag@example.test'])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:messages:search'), ['sandpost:messages:search', 'term', 9, 3])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:messages:move'), ['sandpost:messages:move', { identifiers: ['message-id'], folderIdentifier: null }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:messages:seen'), ['sandpost:messages:seen', { identifiers: ['message-id'], seen: true }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:messages:copy'), ['sandpost:messages:copy', { identifiers: ['message-id'], folderIdentifier: null }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:messages:trash'), ['sandpost:messages:trash', { identifiers: ['message-id'] }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:trash:messages'), ['sandpost:trash:messages', { before: 4, limit: 3 }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:admin:smtp:accesses:update'), ['sandpost:admin:smtp:accesses:update', 'access-id', { enabled: false }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:imap:accounts:update'), ['sandpost:imap:accounts:update', 'account-id', { enabled: false, mode: 'independent' }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:imap:folders:update'), ['sandpost:imap:folders:update', 'account-id', 'folder-id', { name: 'Signups', filter: '' }])
  assert.deepEqual(invoked.find(([channel]) => channel === 'sandpost:imap:folders:delete'), ['sandpost:imap:folders:delete', 'account-id', 'folder-id'])
})

test('preload forwards clipboard text to the main process', async () => {
  const { api, invoked } = await loadPreload()
  assert.equal(Object.isFrozen(api.clipboard), true)
  await api.clipboard.writeText('Subject: hello')
  assert.deepEqual(invoked.at(-1), ['sandpost:clipboard:write', 'Subject: hello'])
})

test('preload asks the main process to show the window', async () => {
  const { api, invoked } = await loadPreload()
  assert.equal(Object.isFrozen(api.window), true)
  await api.window.show()
  assert.deepEqual(invoked, [['sandpost:window:show']])
})

test('preview bridge forwards only dedicated channels and cleans up lifecycle subscriptions', async () => {
  const { api, ipc, invoked } = await loadPreload()
  assert.equal(Object.isFrozen(api.preview), true)
  assert.equal('invoke' in api.preview, false)
  await api.preview.show({ id: 'preview', html: '<p>Mail</p>' })
  await api.preview.layout({ id: 'preview', preview: null, offset: 0, devtools: null, theme: 'dark' })
  await api.preview.inspect({ id: 'preview', open: true, placement: 'window' })
  await api.preview.reveal('preview')
  await api.preview.release('preview')
  await api.preview.linkPopover({ id: 'preview', popover: null })
  assert.deepEqual(invoked.map(([channel]) => channel), ['sandpost:preview:show', 'sandpost:preview:layout', 'sandpost:preview:inspect', 'sandpost:preview:reveal', 'sandpost:preview:release', 'sandpost:preview:popover'])
  const links: any[] = []
  const stopLinks = api.preview.subscribeLinks((link: any) => links.push(link))
  ipc.emit('sandpost:preview:link', {}, { id: 'preview', url: 'https://example.test/' })
  assert.deepEqual(links, [{ id: 'preview', url: 'https://example.test/' }])
  stopLinks()
  assert.equal(ipc.listenerCount('sandpost:preview:link'), 0)
  const scrolls: any[] = []
  const stopScroll = api.preview.subscribeScroll((scroll: any) => scrolls.push(scroll))
  ipc.emit('sandpost:preview:scroll', {}, { id: 'preview', distance: 40 })
  assert.deepEqual(scrolls, [{ id: 'preview', distance: 40 }])
  stopScroll()
  assert.equal(ipc.listenerCount('sandpost:preview:scroll'), 0)
  const states: any[] = []
  const stop = api.preview.subscribe((state: any) => states.push(state))
  const state = { id: 'preview', open: false, ready: false }
  ipc.emit('sandpost:preview:state', {}, state)
  assert.deepEqual(states, [state])
  stop()
  assert.equal(ipc.listenerCount('sandpost:preview:state'), 0)
})

test('preload forwards Persona operations to their dedicated channels', async () => {
  const { api, invoked } = await loadPreload()
  await api.personas.list()
  await api.personas.create({ name: 'Alice', address: 'alice@example.test', script: 'open;', enabled: true })
  await api.personas.setEnabled('persona-id', false)
  await api.personas.messages('persona-id', { limit: 10 })
  await api.personas.execution('persona-id', 'execution-id')
  assert.deepEqual(invoked.slice(-5), [
    ['sandpost:personas:list'],
    ['sandpost:personas:create', { name: 'Alice', address: 'alice@example.test', script: 'open;', enabled: true }],
    ['sandpost:personas:enabled', 'persona-id', false],
    ['sandpost:personas:messages', 'persona-id', { limit: 10 }],
    ['sandpost:personas:execution', 'persona-id', 'execution-id'],
  ])
})

test('preload forwards SMTP Outbound, routing and delivery operations to their dedicated channels', async () => {
  const { api, invoked } = await loadPreload()
  await api.admin.outbound.list()
  await api.admin.outbound.setEnabled('outbound-id', true)
  await api.admin.outbound.testDraft({ name: 'Draft' })
  await api.admin.routing.create('scope-id', { action_type: 'relay' })
  await api.admin.deliveries.list({ limit: 5 })
  await api.admin.deliveries.message('message-id')
  assert.deepEqual(invoked.slice(-7), [
    ['sandpost:admin:outbound:list'],
    ['sandpost:admin:outbound:enabled', 'outbound-id', true],
    ['sandpost:admin:outbound:test-draft', { name: 'Draft' }, null],
    ['sandpost:admin:routing:create', 'scope-id', { action_type: 'relay' }],
    ['sandpost:admin:deliveries:list', { limit: 5 }],
    ['sandpost:admin:deliveries:message', 'message-id'],
  ])
})

test('preload forwards spam engine operations to their dedicated channels', async () => {
  const { api, invoked } = await loadPreload()
  await api.admin.spam.list()
  await api.admin.spam.update('engine', { enabled: true, default_rules: false, version: null })
  await api.admin.spam.install('engine', '1')
  await api.admin.spam.remove('engine')
  await api.admin.spam.removeVersion('engine', '1')
  await api.admin.spam.validateRules('engine', '1')
  await api.admin.spam.openRules('engine', null)
  assert.deepEqual(invoked.slice(-7), [
    ['sandpost:admin:spam:list'],
    ['sandpost:admin:spam:update', 'engine', { enabled: true, default_rules: false, version: null }],
    ['sandpost:admin:spam:install', 'engine', '1'],
    ['sandpost:admin:spam:remove', 'engine'],
    ['sandpost:admin:spam:remove-version', 'engine', '1'],
    ['sandpost:admin:spam:validate-rules', 'engine', '1'],
    ['sandpost:admin:spam:open-rules', 'engine', null],
  ])
})

test('the preload reports the menu state and hands over only the chosen command', async () => {
  const { api, ipc, invoked } = await loadPreload()
  const commands: unknown[][] = []
  const state = { locale: 'it', commands: ['settings'] }
  await api.menu.update(state)
  const stop = api.menu.subscribe((...values: unknown[]) => commands.push(values))
  ipc.emit('sandpost:menu:command', { sender: 'hidden' }, 'settings')
  stop()
  ipc.emit('sandpost:menu:command', {}, 'search')
  assert.deepEqual(invoked, [['sandpost:menu:update', state]])
  assert.deepEqual(commands, [['settings']])
})

test('preload forwards access token operations to their dedicated channels', async () => {
  const { api, invoked } = await loadPreload()
  await api.accessTokens.server()
  await api.accessTokens.list()
  await api.accessTokens.create({ name: 'Agent', permission: 'read', expires_in_days: 30 })
  await api.accessTokens.delete('token-id')
  assert.deepEqual(invoked, [
    ['sandpost:access-tokens:server'],
    ['sandpost:access-tokens:list'],
    ['sandpost:access-tokens:create', { name: 'Agent', permission: 'read', expires_in_days: 30 }],
    ['sandpost:access-tokens:delete', 'token-id'],
  ])
})
