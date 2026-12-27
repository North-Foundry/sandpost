import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { test } from 'vitest'
import { registerDesktopIpc as registerTypedIpc } from '../src/main/ipc'

type Handler = (event: unknown, ...values: unknown[]) => Promise<unknown>

/*
 * The bridge is given stand-ins that implement only what each test calls.
 */
const registerDesktopIpc = registerTypedIpc as unknown as (...values: unknown[]) => void

const id = '00000000-0000-0000-0000-000000000001'
const other = '00000000-0000-0000-0000-000000000002'
const trustedSender = {}
const trustedFrame = {}
const trustedEvent = { sender: trustedSender, senderFrame: trustedFrame }

/**
 * Register the bridge over a runtime that records every call and answers with `answers`.
 */
function setup(answers: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const calls: unknown[][] = []
  const runtime = new Proxy({} as Record<string, unknown>, {
    get: (overrides, name: string) => overrides[name] ?? (async (...values: unknown[]) => {
      calls.push([name, ...values])
      return answers[name]
    }),
  })
  const subscribers = new Map<unknown, number>()
  const clipboard: string[] = []
  const menuStates: unknown[] = []
  const shown: string[] = []
  let keepRunning = true
  let loginStart = 'off'
  let welcomed = 0
  registerDesktopIpc(
    { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
    () => runtime,
    (sender: unknown, frame: unknown) => sender === trustedSender && frame === trustedFrame,
    subscribers,
    (text: string) => clipboard.push(text),
    (state: unknown) => menuStates.push(state),
    () => shown.push('window'),
    () => {},
    {
      state: () => ({ keepRunning, loginStart }),
      setKeepRunning: (enabled: boolean) => { keepRunning = enabled },
      setLoginStart: (choice: string) => { loginStart = choice },
      welcomed: () => { welcomed += 1 },
    },
    async (folder: string) => { shown.push(folder) },
    async (address: string) => { shown.push(address) },
  )

  /**
   * Call one channel as the trusted window would, unless another source is given.
   */
  const invoke = (name: string, values: unknown[] = [], source: unknown = trustedEvent): Promise<unknown> => (
    handlers.get(`sandpost:${name}`)!(source, ...values)
  )
  return { answers: () => welcomed, handlers, calls, runtime, subscribers, clipboard, menuStates, shown, invoke }
}

test('every channel refuses other senders and frames before reaching the runtime', async () => {
  const { handlers, calls, clipboard, menuStates, shown } = setup()
  for (const [channel, handler] of handlers) {
    await assert.rejects(handler({ sender: {}, senderFrame: trustedFrame }, id), /Untrusted IPC sender/, channel)
    await assert.rejects(handler({ sender: trustedSender, senderFrame: null }, id), /Untrusted IPC sender/, channel)
  }
  assert.deepEqual(calls, [])
  assert.deepEqual(clipboard, [])
  assert.deepEqual(menuStates, [])
  assert.deepEqual(shown, [])
})

test('the interface can bring its window forward', async () => {
  const { shown, invoke } = setup()
  await invoke('window:show')
  assert.deepEqual(shown, ['window'])
})

test('the rules folder that opens is the one the server names', async () => {
  const { shown, invoke } = setup({ spamEnginesList: [{ id: 'engine', rules: [{ version: null, directory: '/rules' }, { version: '4', directory: '/rules/4' }] }] })
  await invoke('admin:spam:open-rules', ['engine', null])
  await invoke('admin:spam:open-rules', ['engine', '4'])
  for (const values of [['/etc', null], ['engine', '../4']]) {
    await assert.rejects(invoke('admin:spam:open-rules', values), /no rules folder/)
  }
  assert.deepEqual(shown, ['/rules', '/rules/4'])
})

test('the choice to run in the background is saved and reported', async () => {
  const { invoke } = setup()
  assert.deepEqual(await invoke('background:get'), { keepRunning: true, loginStart: 'off' })
  assert.deepEqual(await invoke('background:keep-running', [false]), { keepRunning: false, loginStart: 'off' })
  assert.deepEqual(await invoke('background:login-start', ['window']), { keepRunning: false, loginStart: 'window' })
  await assert.rejects(invoke('background:login-start', ['on']), /Invalid login choice/)
  await assert.rejects(invoke('background:keep-running', ['no']), /Invalid background choice/)
  assert.deepEqual(await invoke('background:get'), { keepRunning: false, loginStart: 'window' })
})

test('the answers of the first start are saved together, or not at all', async () => {
  const { answers, invoke } = setup()
  for (const choices of [undefined, { keepRunning: false }, { keepRunning: false, loginStart: 'later' }]) {
    await assert.rejects(invoke('background:welcome', [choices]), /Invalid welcome choices/)
  }
  assert.deepEqual(await invoke('background:get'), { keepRunning: true, loginStart: 'off' })
  assert.equal(answers(), 0)
  assert.deepEqual(await invoke('background:welcome', [{ keepRunning: false, loginStart: 'window' }]), { keepRunning: false, loginStart: 'window' })
  assert.equal(answers(), 1)
})

test('an issue opens only on the form of the project', async () => {
  const { shown, invoke } = setup()
  await invoke('admin:logs:open-issue', [{ title: 'Problem', body: 'a&b' }])
  assert.deepEqual(shown, ['https://github.com/North-Foundry/sandpost/issues/new?title=Problem&body=a%26b'])
  for (const input of [undefined, {}, { title: 'a', body: 'b'.repeat(2000) }]) {
    await assert.rejects(invoke('admin:logs:open-issue', [input]), /Invalid issue/)
  }
})

test('channels report a runtime that is not ready', async () => {
  const handlers = new Map<string, Handler>()
  registerDesktopIpc(
    { handle: (channel: string, handler: Handler) => handlers.set(channel, handler) },
    () => undefined, () => true, new Map(), () => {}, () => {}, async () => {},
  )
  await assert.rejects(handlers.get('sandpost:session')!({}), /runtime is not ready/)
})

test('the preload and the main process agree on every channel', () => {
  const preload = readFileSync(path.resolve(import.meta.dirname, '../src/preload/preload.ts'), 'utf8')
  const called = [...preload.matchAll(/ipcRenderer\.invoke\('(sandpost:[^']+)'/g)].map((match) => match[1])
    .filter((channel) => !channel.startsWith('sandpost:preview:'))
  assert.deepEqual([...new Set(called)].sort(), [...setup().handlers.keys()].sort())
})

test('inputs reach the runtime unchanged, because the runtime validates them', async () => {
  const { calls, invoke } = setup()
  const input = { name: 'Anything', unexpected: true }
  const channels: [string, string, unknown[]][] = [
    ['setup', 'setup', [input]],
    ['login', 'login', [input]],
    ['inboxes:create', 'inboxCreate', ['QA', 'qa@example.test']],
    ['views:save', 'viewSave', [input]],
    ['folders:update', 'folderUpdate', [id, input]],
    ['messages:flags', 'messagesSetFlags', [input]],
    ['messages:move', 'messagesMove', [input]],
    ['personas:enabled', 'personaSetEnabled', [id, false]],
    ['imap:folders:update', 'imapFolderUpdate', [id, other, input]],
    ['access-tokens:create', 'accessTokenCreate', [input]],
    ['access-tokens:delete', 'accessTokenDelete', [id]],
    ['admin:users:update', 'userUpdate', [id, input]],
    ['admin:smtp:accesses:update', 'smtpAccessUpdate', [id, input]],
    ['admin:outbound:test-draft', 'outboundTestDraft', [input, null]],
    ['admin:logs:entries', 'logsEntries', [input]],
    ['admin:logs:report-archive', 'logsReportArchive', [input]],
    ['admin:spam:update', 'spamEngineUpdate', [id, input]],
    ['admin:routing:create', 'routingCreate', [id, input]],
  ]
  for (const [channel, , values] of channels) await invoke(channel, [...values, 'never forwarded'])
  assert.deepEqual(calls, channels.map(([, method, values]) => [method, ...values]))
})

test('listing options become the positional arguments of the runtime', async () => {
  const { calls, invoke } = setup()
  await invoke('messages:list', [{ before: 8, limit: 3, inboxId: id, viewId: other, query: 'subject == "x"' }])
  await invoke('messages:list')
  await invoke('messages:search', ['needle', 9, 4])
  await invoke('folders:messages', [id, { before: 0, limit: 10, query: 'x' }])
  await invoke('trash:messages', [null])
  await invoke('personas:messages', [id, { limit: 10 }])
  await invoke('personas:executions', [id, { before: 5, limit: 20, query: 'ignored' }])
  await invoke('admin:deliveries:list')
  assert.deepEqual(calls, [
    ['messagesList', 8, 3, id, other, 'subject == "x"'],
    ['messagesList', undefined, undefined, undefined, undefined, undefined],
    ['messagesSearch', 'needle', 9, 4],
    ['folderMessages', id, 0, 10, 'x'],
    ['trashMessages', undefined, undefined, undefined],
    ['personaMessages', id, undefined, 10, undefined],
    ['personaExecutions', id, 5, 20],
    ['deliveriesList', {}],
  ])
})

test('scope assignments swap the scope and user for the runtime', async () => {
  const { calls, invoke } = setup()
  await invoke('admin:scopes:assign', [other, id])
  await invoke('admin:scopes:unassign', [other, id])
  assert.deepEqual(calls, [['scopeAssign', id, other], ['scopeAssignmentRemove', id, other]])
})

test('raw messages and attachments leave as plain bytes', async () => {
  const { invoke } = setup({ messageRaw: Buffer.from([1, 2]), messageAttachment: Buffer.from([3, 0, 255]) })
  const raw = await invoke('messages:raw', [id])
  const attachment = await invoke('messages:attachment', [id, 0])
  assert.deepEqual(raw, new Uint8Array([1, 2]))
  assert.deepEqual(attachment, new Uint8Array([3, 0, 255]))
  assert.equal(Buffer.isBuffer(raw) || Buffer.isBuffer(attachment), false)
})

test('events need a live session and are counted per window', async () => {
  const { runtime, subscribers, invoke } = setup()
  runtime.session = async () => { throw new Error('Authentication') }
  await assert.rejects(invoke('events:subscribe'), /Authentication/)
  runtime.session = async () => null
  await assert.rejects(invoke('events:subscribe'), /Authentication/)
  assert.equal(subscribers.has(trustedSender), false)

  runtime.session = async () => ({ id: 'owner' })
  await invoke('events:subscribe')
  await invoke('events:subscribe')
  await invoke('events:unsubscribe')
  assert.equal(subscribers.get(trustedSender), 1)
  await invoke('events:unsubscribe')
  assert.equal(subscribers.has(trustedSender), false)
})

test('logout removes event delivery before waiting for native revocation', async () => {
  const { runtime, subscribers, invoke } = setup()
  subscribers.set(trustedSender, 1)
  let finishLogout = (): void => {}
  runtime.logout = () => new Promise<void>((resolve) => { finishLogout = resolve })
  const pending = invoke('logout')
  assert.equal(subscribers.has(trustedSender), false)
  finishLogout()
  await pending
})

test('the clipboard accepts only bounded text', async () => {
  const { clipboard, invoke } = setup()
  await invoke('clipboard:write', ['From: a@example.test\nTo: b@example.test'])
  await invoke('clipboard:write', [''])
  for (const value of [undefined, 42, { text: 'x' }, 'x'.repeat(1_048_577)]) {
    await assert.rejects(invoke('clipboard:write', [value]), /Invalid clipboard text/)
  }
  assert.deepEqual(clipboard, ['From: a@example.test\nTo: b@example.test', ''])
})
