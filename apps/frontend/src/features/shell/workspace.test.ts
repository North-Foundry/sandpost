import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Inbox, MessageSummary, Persona, SandpostClient, SavedView, SessionUser } from '@/api/contracts'
import { createWorkspace, DEFAULT_INBOX, TRASH_FOLDER_ID } from './workspace'

const owner: SessionUser = { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'owner' }
const member: SessionUser = { ...owner, id: 'member', role: 'member' }
const addressInbox: Inbox = { id: 'address', name: 'QA', address: 'qa@sandpost.local', system: false }
const addressView: SavedView = { id: 'address', ownerId: 'owner', name: 'QA', filter: 'envelope.to.address == "qa@sandpost.local"' }
const smartView: SavedView = { id: 'smart', ownerId: 'owner', name: 'Receipts', filter: 'subject contains "Receipt"' }
const alice: Persona = {
  id: 'persona-alice', ownerId: 'owner', name: 'Alice', address: 'alice@example.test', script: 'open;', enabled: true,
  revision: 1, createdAt: 1, updatedAt: 1, addressAccess: 'confirmed', lastExecution: null
}
const zed: Persona = { ...alice, id: 'persona-zed', name: 'Zed', address: 'zed@example.test' }

/**
 * Create a promise whose resolution the test controls to model a pending request.
 */
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

/**
 * Drain the promise continuations used by workspace startup and refresh flows.
 */
async function flush(): Promise<void> {
  for (let index = 0; index < 6; index += 1) await Promise.resolve()
}

/**
 * Build a client double with session, inbox, view, event, and message responses.
 */
function createClient(user: SessionUser | null): SandpostClient {
  return {
    session: vi.fn(async () => user),
    logout: vi.fn(async () => { }),
    inboxes: { list: vi.fn(async () => [DEFAULT_INBOX, addressInbox]), create: vi.fn() },
    views: { list: vi.fn(async () => [addressView, smartView]), save: vi.fn(async (view) => view), delete: vi.fn(async () => { }) },
    folders: { list: vi.fn(async () => []), create: vi.fn(), update: vi.fn(), delete: vi.fn(), listMessages: vi.fn(async () => []) },
    imap: { list: vi.fn(async () => []) },
    personas: {
      list: vi.fn(async () => [zed, alice]),
      create: vi.fn(async (input) => ({ ...alice, ...input, id: 'created' })),
      update: vi.fn(),
      setEnabled: vi.fn(async (id: string, enabled: boolean) => ({ ...(id === alice.id ? alice : zed), enabled })),
      delete: vi.fn(async () => { })
    },
    events: { subscribe: vi.fn(async () => () => { }) },
    messages: { list: vi.fn(async () => []), setSeen: vi.fn(async () => 1) }
  } as unknown as SandpostClient
}

describe('workspace', () => {
  let stop: (() => void) | undefined
  afterEach(() => { stop?.() })

  it('lists Trash after the inbox, then address inboxes and smart folders once each', async () => {
    const created = createWorkspace(createClient(owner), { onSignedOut: vi.fn() })
    stop = created.stop
    created.start()
    await flush()
    expect(created.workspace.folders.value.map((folder) => [folder.kind, folder.id])).toEqual([
      ['inbox', DEFAULT_INBOX.id], ['trash', TRASH_FOLDER_ID], ['address', 'address'], ['smart', 'smart']
    ])
    expect(created.workspace.findFolder(undefined)?.kind).toBe('inbox')
    expect(created.workspace.findFolder('trash')).toMatchObject({ kind: 'trash', name: 'Trash', view: null, manual: null })
    expect(created.workspace.findFolder('address')?.view).toEqual(addressView)
  })

  it('keeps a created inbox when an older folder-list request resolves afterward', async () => {
    const client = createClient(owner)
    const staleList = deferred<Inbox[]>()
    vi.mocked(client.inboxes.list).mockReturnValueOnce(staleList.promise)
    const created: Inbox = { id: 'created', name: 'Signup', address: 'signup@sandpost.local', system: false }
    vi.mocked(client.inboxes.create).mockResolvedValueOnce(created)
    const { workspace, start, stop: stopWorkspace } = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = stopWorkspace
    start()

    await workspace.createAddressInbox({ name: 'Signup', address: 'signup@sandpost.local' })
    staleList.resolve([DEFAULT_INBOX])
    await flush()
    expect(workspace.findFolder('created')).toMatchObject({ kind: 'address', address: 'signup@sandpost.local' })
  })

  it('shows administration to owners only', async () => {
    for (const [user, expected] of [
      [owner, true], [member, false], [{ ...member, role: 'viewer' }, false]
    ] as const) {
      const created = createWorkspace(createClient(user), { onSignedOut: vi.fn() })
      created.start()
      await flush()
      expect(created.workspace.canAdminister.value).toBe(expected)
      expect(created.workspace.capabilitiesLoaded.value).toBe(true)
      created.stop()
    }
  })

  it('updates address inbox names and icons immediately while preserving their recipient filter', async () => {
    const client = createClient(owner)
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = created.stop
    created.start()
    await flush()
    const saved = { ...addressView, name: 'Testing', icon: 'flask-conical' }
    await created.workspace.saveView(saved)
    expect(client.views.save).toHaveBeenCalledWith(saved)
    expect(created.workspace.findFolder('address')).toMatchObject({
      kind: 'address', name: 'Testing', address: addressInbox.address,
      view: { icon: 'flask-conical', filter: addressView.filter }
    })
    await created.workspace.saveView({ ...saved, icon: null })
    expect(created.workspace.findFolder('address')?.view?.icon).toBeNull()
  })

  it('returns to login when the session is missing and after signing out', async () => {
    const onSignedOut = vi.fn()
    const signedOut = createWorkspace(createClient(null), { onSignedOut })
    signedOut.start()
    await flush()
    expect(onSignedOut).toHaveBeenCalledOnce()
    signedOut.stop()

    const client = createClient(owner)
    const created = createWorkspace(client, { onSignedOut })
    stop = created.stop
    await created.workspace.logout()
    expect(client.logout).toHaveBeenCalledOnce()
    expect(onSignedOut).toHaveBeenCalledTimes(2)
  })

  it('removes a deleted folder locally and forwards events to listeners until stopped', async () => {
    const client = createClient(owner)
    let dispatch!: Parameters<SandpostClient['events']['subscribe']>[0]
    vi.mocked(client.events.subscribe).mockImplementation(async (listener) => { dispatch = listener; return () => { } })
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    created.start()
    await flush()

    await created.workspace.deleteView('smart')
    expect(created.workspace.findFolder('smart')).toBeNull()

    const received: string[] = []
    created.workspace.onMailEvent((event) => received.push(event.type))
    dispatch({ type: 'disconnected' })
    expect(created.workspace.connection.value).toBe('disconnected')
    dispatch({ type: 'ready' })
    expect(created.workspace.connection.value).toBe('connected')
    created.stop()
    dispatch({ type: 'resync' })
    expect(received).toEqual(['disconnected', 'ready'])
  })

  /**
   * Emptying the Trash from any place resyncs open lists; a failure reaches the caller without a resync.
   */
  it('empties the Trash through the client and resyncs mail listeners', async () => {
    const client = createClient(owner)
    Object.assign(client, { trash: { empty: vi.fn(async () => 2) } })
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = created.stop
    created.start()
    await flush()
    const received: string[] = []
    created.workspace.onMailEvent((event) => received.push(event.type))

    await created.workspace.emptyTrash()
    expect(client.trash.empty).toHaveBeenCalledOnce()
    expect(received).toEqual(['resync'])

    vi.mocked(client.trash.empty).mockRejectedValueOnce(new Error('Forbidden'))
    await expect(created.workspace.emptyTrash()).rejects.toThrow('Forbidden')
    expect(received).toEqual(['resync'])
  })

  it('tells an empty Trash from one that holds a message', async () => {
    const client = createClient(owner)
    const listMessages = vi.fn(async (): Promise<Partial<MessageSummary>[]> => [])
    Object.assign(client, { trash: { listMessages } })
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = created.stop

    await expect(created.workspace.isTrashEmpty()).resolves.toBe(true)
    listMessages.mockResolvedValueOnce([{ id: 'trashed' }])
    await expect(created.workspace.isTrashEmpty()).resolves.toBe(false)
    expect(listMessages).toHaveBeenLastCalledWith({ limit: 1 })
  })

  it('counts unseen Inbox messages across pages, recounts after mail events, and updates when one is marked read', async () => {
    vi.useFakeTimers()
    try {
      const client = createClient(owner)

      /**
 * Build a page of unread message summaries with descending sequence numbers.
 */
      const summaries = (count: number, offset = 0) => Array.from({ length: count }, (_, index) => ({ id: `m${offset + index}`, sequence: 1000 - offset - index, seen: false }) as MessageSummary)
      vi.mocked(client.messages.list).mockResolvedValueOnce(summaries(100)).mockResolvedValueOnce(summaries(20, 100))
      let dispatch!: Parameters<SandpostClient['events']['subscribe']>[0]
      vi.mocked(client.events.subscribe).mockImplementation(async (listener) => { dispatch = listener; return () => { } })
      const created = createWorkspace(client, { onSignedOut: vi.fn() })
      stop = created.stop
      expect(created.workspace.inboxUnreadCount.value).toBeNull()
      created.start()
      await flush()
      expect(vi.mocked(client.messages.list).mock.calls.map(([options]) => options)).toEqual([{ before: undefined, limit: 100 }, { before: 901, limit: 100 }])
      expect(created.workspace.inboxUnreadCount.value).toBe(120)

      await created.workspace.setSeen(['m0'], true)
      await created.workspace.setSeen(['m0'], true)
      expect(created.workspace.inboxUnreadCount.value).toBe(119)

      vi.mocked(client.messages.list).mockResolvedValueOnce(summaries(3).map((message) => ({ ...message, seen: message.id === 'm0' })))
      dispatch({ type: 'message', id: 'm0', sequence: 1000 })
      dispatch({ type: 'message', id: 'm1', sequence: 999 })
      await vi.runAllTimersAsync()
      expect(client.messages.list).toHaveBeenCalledTimes(3)
      expect(created.workspace.inboxUnreadCount.value).toBe(2)
    }
    finally { vi.useRealTimers() }
  })

  it('rejects a stale unread scan after an accepted shared Seen write', async () => {
    vi.useFakeTimers()
    try {
      const client = createClient(owner)
      const oldPage = deferred<MessageSummary[]>()
      vi.mocked(client.messages.list).mockReturnValueOnce(oldPage.promise)
        .mockResolvedValue([{ id: 'm0', sequence: 1, seen: true } as MessageSummary])
      const created = createWorkspace(client, { onSignedOut: vi.fn() })
      stop = created.stop
      created.start()
      await flush()
      await created.workspace.setSeen(['m0'], true)
      oldPage.resolve([{ id: 'm0', sequence: 1, seen: false } as MessageSummary])
      await flush()
      expect(created.workspace.inboxUnreadCount.value).toBeNull()
      await vi.runAllTimersAsync()
      expect(created.workspace.inboxUnreadCount.value).toBe(0)
      expect(created.workspace.viewedMessageIds.value.has('m0')).toBe(true)
    }
    finally { vi.useRealTimers() }
  })

  it('keeps counting past server Seen mail until the unread limit is reached, and rescans when a Seen change frees room', async () => {
    vi.useFakeTimers()
    const seenIdentifiers = new Set(Array.from({ length: 10 }, (_, index) => `m${index}`))
    try {
      const client = createClient(owner)
      vi.mocked(client.messages.setSeen).mockImplementation(async (identifiers, seen) => {
        for (const id of identifiers) {
          if (seen) seenIdentifiers.add(id)
          else seenIdentifiers.delete(id)
        }
        return identifiers.length
      })
      /*
       * 1,500 messages, newest first, with sequences 1500 down to 1.
       */
      vi.mocked(client.messages.list).mockImplementation(async (options) => {
        const newest = Math.min(options?.before !== undefined ? options.before - 1 : 1500, 1500)
        const count = Math.max(0, Math.min(options?.limit ?? 50, newest))
        return Array.from({ length: count }, (_, index) => ({ id: `m${1500 - newest + index}`, sequence: newest - index, seen: seenIdentifiers.has(`m${1500 - newest + index}`) }) as MessageSummary)
      })
      const created = createWorkspace(client, { onSignedOut: vi.fn() })
      stop = created.stop
      created.start()
      await vi.runAllTimersAsync()
      /*
       * Ten pages hold only 990 unread messages, so the scan reads an eleventh page and stops there.
       */
      expect(client.messages.list).toHaveBeenCalledTimes(11)
      expect(created.workspace.inboxUnreadCount.value).toBe(1090)

      await created.workspace.setSeen(['m20'], true)
      await vi.runAllTimersAsync()
      expect(client.messages.list).toHaveBeenCalledTimes(22)
      expect(created.workspace.inboxUnreadCount.value).toBe(1089)
    }
    finally {
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })

  it('lists Personas as their own sorted views and keeps local changes', async () => {
    const client = createClient(owner)
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = created.stop
    created.start()
    await flush()
    const { workspace } = created
    expect(workspace.personasAvailable).toBe(true)
    expect(workspace.personaFolders.value.map((folder) => [folder.kind, folder.name, folder.address])).toEqual([
      ['persona', 'Alice', 'alice@example.test'], ['persona', 'Zed', 'zed@example.test']
    ])
    expect(workspace.folders.value.some((folder) => folder.kind === 'persona')).toBe(false)
    expect(workspace.findFolder(alice.id)).toMatchObject({ kind: 'persona', persona: alice })
    await workspace.setPersonaEnabled(alice.id, false)
    expect(workspace.findFolder(alice.id)?.persona?.enabled).toBe(false)
    await workspace.savePersona(null, { name: 'Bea', address: 'bea@example.test', script: 'open;', enabled: true })
    expect(workspace.personaFolders.value.map((folder) => folder.name)).toEqual(['Alice', 'Bea', 'Zed'])
    await workspace.deletePersona(zed.id)
    expect(workspace.findFolder(zed.id)).toBeNull()
  })

  it('offers no Personas when the transport lacks them', async () => {
    const client = createClient(owner)
    delete (client as { personas?: unknown }).personas
    const created = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = created.stop
    created.start()
    await flush()
    expect(created.workspace.personasAvailable).toBe(false)
    expect(created.workspace.personaFolders.value).toEqual([])
    expect(created.workspace.foldersError.value).toBe('')
  })

  it('rereads the services waiting for their address after a resync, not after each message', async () => {
    const client = createClient(owner)
    const waiting = { service: 'smtp' as const, address: '127.0.0.1:1025', reason: 'address_in_use' as const, error: 'in use' }
    const listenerProblems = vi.fn(async () => [waiting])
    client.listenerProblems = listenerProblems
    const { workspace, start, stop: stopWorkspace } = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = stopWorkspace
    start()
    await flush()
    expect(workspace.listenerProblems.value).toEqual([waiting])

    const dispatch = vi.mocked(client.events.subscribe).mock.calls[0][0]
    listenerProblems.mockResolvedValue([])
    dispatch({ type: 'message', id: 'new', sequence: 1 })
    await flush()
    expect(listenerProblems).toHaveBeenCalledOnce()
    dispatch({ type: 'resync' })
    await flush()
    expect(workspace.listenerProblems.value).toEqual([])
  })

  it('offers sharing only once the server says so, and never without the client', async () => {
    const client = createClient(owner)
    client.shares = { server: vi.fn(async () => ({ enabled: true, publicUrl: null })) } as unknown as SandpostClient['shares']
    const { workspace, start, stop: stopWorkspace } = createWorkspace(client, { onSignedOut: vi.fn() })
    stop = stopWorkspace
    expect(workspace.messageSharing.value.enabled).toBe(false)
    start()
    await flush()
    expect(workspace.messageSharing.value.enabled).toBe(true)
    expect(createWorkspace(createClient(owner), { onSignedOut: vi.fn() }).workspace.messageSharing.value.enabled).toBe(false)
  })
})
