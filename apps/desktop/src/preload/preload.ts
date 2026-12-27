import { contextBridge, ipcRenderer, webFrame, type IpcRendererEvent } from 'electron'
import type { DesktopMenuCommand, SandpostDesktopBridge, WireDesktopEvent } from '../../../frontend/src/api/desktop'
import { COVER_STYLE } from '../../../frontend/src/features/splash/cover'

type DesktopListener = (event: WireDesktopEvent) => void

/**
 * Main passes the window chrome mode so the renderer can reserve space for native window controls.
 */
const titleBar = process.argv.includes('--sandpost-title-bar=inset') ? 'inset' : 'native'

/**
 * Main marks the first window it opens, the only one that plays the opening animation.
 */
const firstWindow = process.argv.includes('--sandpost-first-window')

/*
 * Keep the first window on the color it opened with until the interface is ready to be seen. Reloading
 * it does not play the animation again, so the color would only flash.
 */
const [navigation] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[]
if (firstWindow && navigation?.type !== 'reload') webFrame.insertCSS(COVER_STYLE)

/**
 * Freeze an object and every object inside it.
 */
function deepFreeze<Value extends object>(value: Value): Value {
  for (const nested of Object.values(value)) {
    if (nested && typeof nested === 'object') deepFreeze(nested)
  }
  return Object.freeze(value)
}

/**
 * The narrow API the renderer sees; every call goes through a validated IPC channel.
 */
const desktop: SandpostDesktopBridge = deepFreeze({
  runtime: 'electron',
  titleBar,
  firstWindow,
  logs: {
    report: (message, stack) => ipcRenderer.invoke('sandpost:logs:report', message, stack),
  },
  preview: {
    show: (input) => ipcRenderer.invoke('sandpost:preview:show', input),
    layout: (input) => ipcRenderer.invoke('sandpost:preview:layout', input),
    inspect: (input) => ipcRenderer.invoke('sandpost:preview:inspect', input),
    reveal: (id) => ipcRenderer.invoke('sandpost:preview:reveal', id),
    release: (id) => ipcRenderer.invoke('sandpost:preview:release', id),
    subscribe: (listener) => {
      const receive = (_event: IpcRendererEvent, state: Parameters<typeof listener>[0]) => listener(state)
      ipcRenderer.on('sandpost:preview:state', receive)
      return () => ipcRenderer.removeListener('sandpost:preview:state', receive)
    },
    subscribeLinks: (listener) => {
      const receive = (_event: IpcRendererEvent, link: Parameters<typeof listener>[0]) => listener(link)
      ipcRenderer.on('sandpost:preview:link', receive)
      return () => ipcRenderer.removeListener('sandpost:preview:link', receive)
    },
    subscribeScroll: (listener) => {
      const receive = (_event: IpcRendererEvent, scroll: Parameters<typeof listener>[0]) => listener(scroll)
      ipcRenderer.on('sandpost:preview:scroll', receive)
      return () => ipcRenderer.removeListener('sandpost:preview:scroll', receive)
    },
    linkPopover: (input) => ipcRenderer.invoke('sandpost:preview:popover', input),
  },
  menu: {
    update: (state) => ipcRenderer.invoke('sandpost:menu:update', state),
    subscribe: (listener) => {
      const receive = (_event: IpcRendererEvent, command: DesktopMenuCommand) => listener(command)
      ipcRenderer.on('sandpost:menu:command', receive)
      return () => ipcRenderer.removeListener('sandpost:menu:command', receive)
    },
  },
  window: {
    show: () => ipcRenderer.invoke('sandpost:window:show'),
    setZoom: (factor) => ipcRenderer.invoke('sandpost:window:zoom', factor),
  },
  background: {
    get: () => ipcRenderer.invoke('sandpost:background:get'),
    setKeepRunning: (enabled) => ipcRenderer.invoke('sandpost:background:keep-running', enabled),
    setLoginStart: (choice) => ipcRenderer.invoke('sandpost:background:login-start', choice),
    welcome: (choices) => ipcRenderer.invoke('sandpost:background:welcome', choices),
  },
  instanceStatus: () => ipcRenderer.invoke('sandpost:instance-status'),
  setup: (input) => ipcRenderer.invoke('sandpost:setup', input),
  login: (input) => ipcRenderer.invoke('sandpost:login', input),
  session: () => ipcRenderer.invoke('sandpost:session'),
  logout: () => ipcRenderer.invoke('sandpost:logout'),
  listenerProblems: () => ipcRenderer.invoke('sandpost:listener-problems'),
  inboxes: {
    list: () => ipcRenderer.invoke('sandpost:inboxes:list'),
    create: (name, address) => ipcRenderer.invoke('sandpost:inboxes:create', name, address),
  },
  views: {
    list: () => ipcRenderer.invoke('sandpost:views:list'),
    save: (input) => ipcRenderer.invoke('sandpost:views:save', input),
    delete: (id) => ipcRenderer.invoke('sandpost:views:delete', id),
  },
  folders: {
    list: () => ipcRenderer.invoke('sandpost:folders:list'),
    create: (input) => ipcRenderer.invoke('sandpost:folders:create', input),
    update: (id, input) => ipcRenderer.invoke('sandpost:folders:update', id, input),
    delete: (id) => ipcRenderer.invoke('sandpost:folders:delete', id),
    listMessages: (id, options) => ipcRenderer.invoke('sandpost:folders:messages', id, options),
  },
  messages: {
    list: (options) => ipcRenderer.invoke('sandpost:messages:list', options),
    search: (query, before, limit) => ipcRenderer.invoke('sandpost:messages:search', query, before, limit),
    setSeen: (input) => ipcRenderer.invoke('sandpost:messages:seen', input),
    copy: (input) => ipcRenderer.invoke('sandpost:messages:copy', input),
    setFlags: (input) => ipcRenderer.invoke('sandpost:messages:flags', input),
    get: (id) => ipcRenderer.invoke('sandpost:messages:get', id),
    getRaw: async (id) => new Uint8Array(await ipcRenderer.invoke('sandpost:messages:raw', id)),
    htmlCheck: (id) => ipcRenderer.invoke('sandpost:messages:html-check', id),
    spamEngines: (id) => ipcRenderer.invoke('sandpost:messages:spam-engines', id),
    spamCheck: (id, engineId) => ipcRenderer.invoke('sandpost:messages:spam-check', id, engineId),
    linkCheck: (id) => ipcRenderer.invoke('sandpost:messages:link-check', id),
    linkCheckStart: (id) => ipcRenderer.invoke('sandpost:messages:link-check:start', id),
    checkLinks: (input) => ipcRenderer.invoke('sandpost:messages:check-links', input),
    getAttachment: async (id, index) => new Uint8Array(await ipcRenderer.invoke('sandpost:messages:attachment', id, index)),
    delete: (id) => ipcRenderer.invoke('sandpost:messages:delete', id),
    move: (input) => ipcRenderer.invoke('sandpost:messages:move', input),
    trash: (input) => ipcRenderer.invoke('sandpost:messages:trash', input),
  },
  trash: {
    listMessages: (options) => ipcRenderer.invoke('sandpost:trash:messages', options),
    empty: () => ipcRenderer.invoke('sandpost:trash:empty'),
  },
  imap: {
    server: () => ipcRenderer.invoke('sandpost:imap:server'),
    list: () => ipcRenderer.invoke('sandpost:imap:accounts:list'),
    get: (id) => ipcRenderer.invoke('sandpost:imap:accounts:get', id),
    create: (input) => ipcRenderer.invoke('sandpost:imap:accounts:create', input),
    update: (id, input) => ipcRenderer.invoke('sandpost:imap:accounts:update', id, input),
    delete: (id) => ipcRenderer.invoke('sandpost:imap:accounts:delete', id),
    regenerate: (id) => ipcRenderer.invoke('sandpost:imap:accounts:regenerate', id),
    restore: (id) => ipcRenderer.invoke('sandpost:imap:accounts:restore', id),
    folders: {
      create: (accountId, input) => ipcRenderer.invoke('sandpost:imap:folders:create', accountId, input),
      update: (accountId, folderId, input) => ipcRenderer.invoke('sandpost:imap:folders:update', accountId, folderId, input),
      delete: (accountId, folderId) => ipcRenderer.invoke('sandpost:imap:folders:delete', accountId, folderId),
    },
  },
  accessTokens: {
    server: () => ipcRenderer.invoke('sandpost:access-tokens:server'),
    list: () => ipcRenderer.invoke('sandpost:access-tokens:list'),
    create: (input) => ipcRenderer.invoke('sandpost:access-tokens:create', input),
    delete: (id) => ipcRenderer.invoke('sandpost:access-tokens:delete', id),
  },
  personas: {
    list: () => ipcRenderer.invoke('sandpost:personas:list'),
    get: (id) => ipcRenderer.invoke('sandpost:personas:get', id),
    create: (input) => ipcRenderer.invoke('sandpost:personas:create', input),
    update: (id, input) => ipcRenderer.invoke('sandpost:personas:update', id, input),
    setEnabled: (id, enabled) => ipcRenderer.invoke('sandpost:personas:enabled', id, enabled),
    delete: (id) => ipcRenderer.invoke('sandpost:personas:delete', id),
    validate: (script) => ipcRenderer.invoke('sandpost:personas:validate', script),
    messages: (id, options) => ipcRenderer.invoke('sandpost:personas:messages', id, options),
    executions: (id, options) => ipcRenderer.invoke('sandpost:personas:executions', id, options),
    execution: (id, executionId) => ipcRenderer.invoke('sandpost:personas:execution', id, executionId),
  },
  admin: {
    scopes: {
      list: () => ipcRenderer.invoke('sandpost:admin:scopes:list'),
      save: (input) => ipcRenderer.invoke('sandpost:admin:scopes:save', input),
      delete: (id) => ipcRenderer.invoke('sandpost:admin:scopes:delete', id),
      preview: (input) => ipcRenderer.invoke('sandpost:admin:scopes:preview', input),
      assignments: (scopeId) => ipcRenderer.invoke('sandpost:admin:scopes:assignments', scopeId),
      assign: (scopeId, userId) => ipcRenderer.invoke('sandpost:admin:scopes:assign', scopeId, userId),
      unassign: (scopeId, userId) => ipcRenderer.invoke('sandpost:admin:scopes:unassign', scopeId, userId),
    },
    users: {
      list: () => ipcRenderer.invoke('sandpost:admin:users:list'),
      create: (input) => ipcRenderer.invoke('sandpost:admin:users:create', input),
      update: (id, input) => ipcRenderer.invoke('sandpost:admin:users:update', id, input),
      delete: (id) => ipcRenderer.invoke('sandpost:admin:users:delete', id),
    },
    smtp: {
      server: () => ipcRenderer.invoke('sandpost:admin:smtp:server:get'),
      list: () => ipcRenderer.invoke('sandpost:admin:smtp:accesses:list'),
      create: (input) => ipcRenderer.invoke('sandpost:admin:smtp:accesses:create', input),
      regenerate: (id) => ipcRenderer.invoke('sandpost:admin:smtp:accesses:regenerate', id),
      update: (id, input) => ipcRenderer.invoke('sandpost:admin:smtp:accesses:update', id, input),
      delete: (id) => ipcRenderer.invoke('sandpost:admin:smtp:accesses:delete', id),
    },
    spam: {
      list: () => ipcRenderer.invoke('sandpost:admin:spam:list'),
      update: (id, input) => ipcRenderer.invoke('sandpost:admin:spam:update', id, input),
      install: (id, version) => ipcRenderer.invoke('sandpost:admin:spam:install', id, version),
      remove: (id) => ipcRenderer.invoke('sandpost:admin:spam:remove', id),
      removeVersion: (id, version) => ipcRenderer.invoke('sandpost:admin:spam:remove-version', id, version),
      validateRules: (id, version) => ipcRenderer.invoke('sandpost:admin:spam:validate-rules', id, version),
      openRules: (id, version) => ipcRenderer.invoke('sandpost:admin:spam:open-rules', id, version),
    },
    logs: {
      overview: () => ipcRenderer.invoke('sandpost:admin:logs:overview'),
      entries: (query) => ipcRenderer.invoke('sandpost:admin:logs:entries', query),
      file: (file) => ipcRenderer.invoke('sandpost:admin:logs:file', file),
      report: (hour) => ipcRenderer.invoke('sandpost:admin:logs:report', hour),
      reportArchive: (hour) => ipcRenderer.invoke('sandpost:admin:logs:report-archive', hour),
      dismissCrash: (source) => ipcRenderer.invoke('sandpost:admin:logs:dismiss-crash', source),
      openIssue: (issue) => ipcRenderer.invoke('sandpost:admin:logs:open-issue', issue),
    },
    outbound: {
      policy: () => ipcRenderer.invoke('sandpost:admin:outbound:policy'),
      list: () => ipcRenderer.invoke('sandpost:admin:outbound:list'),
      get: (id) => ipcRenderer.invoke('sandpost:admin:outbound:get', id),
      create: (input) => ipcRenderer.invoke('sandpost:admin:outbound:create', input),
      update: (id, input) => ipcRenderer.invoke('sandpost:admin:outbound:update', id, input),
      setEnabled: (id, enabled) => ipcRenderer.invoke('sandpost:admin:outbound:enabled', id, enabled),
      delete: (id) => ipcRenderer.invoke('sandpost:admin:outbound:delete', id),
      test: (id) => ipcRenderer.invoke('sandpost:admin:outbound:test', id),
      testDraft: (input, id) => ipcRenderer.invoke('sandpost:admin:outbound:test-draft', input, id ?? null),
    },
    routing: {
      list: (scopeId) => ipcRenderer.invoke('sandpost:admin:routing:list', scopeId),
      create: (scopeId, input) => ipcRenderer.invoke('sandpost:admin:routing:create', scopeId, input),
      update: (id, input) => ipcRenderer.invoke('sandpost:admin:routing:update', id, input),
      delete: (id) => ipcRenderer.invoke('sandpost:admin:routing:delete', id),
    },
    deliveries: {
      list: (options) => ipcRenderer.invoke('sandpost:admin:deliveries:list', options),
      get: (id) => ipcRenderer.invoke('sandpost:admin:deliveries:get', id),
      retry: (id) => ipcRenderer.invoke('sandpost:admin:deliveries:retry', id),
      message: (messageId) => ipcRenderer.invoke('sandpost:admin:deliveries:message', messageId),
    },
    validateQuery: (query) => ipcRenderer.invoke('sandpost:admin:query:validate', query),
  },
  clipboard: {
    writeText: (text) => ipcRenderer.invoke('sandpost:clipboard:write', text),
  },
  events: {
    subscribe: async (listener) => {
      if (typeof listener !== 'function') throw new TypeError('Event listener must be a function')
      return addSubscription(listener)
    },
  },
})

const listeners = new Set<DesktopListener>()
const queuedEvents: WireDesktopEvent[] = []
let subscribePromise: Promise<void> | undefined
let mainSubscribed = false

/**
 * Hand an event to every listener, so that one failing does not stop the others.
 */
function dispatch(event: WireDesktopEvent): void {
  for (const listener of [...listeners]) {
    try { listener(event) } catch (error) { console.error('Sandpost event listener failed:', error) }
  }
}

/**
 * Accept only well-formed events, keeping them until the subscription is acknowledged.
 */
function receive(_event: IpcRendererEvent, payload: unknown): void {
  if (!payload || typeof payload !== 'object' || !('type' in payload)) return
  const value = payload as { type: unknown, id?: unknown, seq?: unknown }
  let normalized: WireDesktopEvent | null = null
  if (value.type === 'message' && typeof value.id === 'string' && typeof value.seq === 'number' && Number.isSafeInteger(value.seq) && value.seq >= 0) {
    normalized = { type: 'message', id: value.id, seq: value.seq }
  } else if (value.type === 'resync' || value.type === 'ready' || value.type === 'disconnected') {
    normalized = { type: value.type }
  }
  if (!normalized) return
  if (mainSubscribed) dispatch(normalized)
  else queuedEvents.push(normalized)
}

/**
 * Subscribe one listener, sharing a single main process subscription, and return how to stop it.
 */
async function addSubscription(listener: DesktopListener): Promise<() => void> {
  const first = listeners.size === 0
  listeners.add(listener)
  if (mainSubscribed) {
    listener({ type: 'ready' })
  } else {
    if (first) ipcRenderer.on('sandpost:event', receive)
    if (!subscribePromise) {
      subscribePromise = ipcRenderer.invoke('sandpost:events:subscribe').then(() => {
        mainSubscribed = true
        if (listeners.size === 0) {
          mainSubscribed = false
          return ipcRenderer.invoke('sandpost:events:unsubscribe')
        }
        dispatch({ type: 'ready' })
        for (const event of queuedEvents.splice(0)) dispatch(event)
      }).finally(() => { subscribePromise = undefined })
    }
    try {
      await subscribePromise
    } catch (error) {
      listeners.delete(listener)
      if (listeners.size === 0) ipcRenderer.removeListener('sandpost:event', receive)
      throw error
    }
  }

  let active = true
  return () => {
    if (!active) return
    active = false
    listeners.delete(listener)
    if (listeners.size !== 0) return
    ipcRenderer.removeListener('sandpost:event', receive)
    queuedEvents.length = 0
    if (mainSubscribed) {
      mainSubscribed = false
      void ipcRenderer.invoke('sandpost:events:unsubscribe').catch(() => {})
    }
  }
}

contextBridge.exposeInMainWorld('sandpost', desktop)
