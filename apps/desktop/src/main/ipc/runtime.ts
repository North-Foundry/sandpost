import type { ActiveSpamEngine } from '../../../../frontend/src/api/contracts'
import type { WireCompatibilityReport, WireInbox, WireMessageDetail, WireMessageSummary, WireSpamCheck } from '../../../../frontend/src/api/wire'

/**
 * Paging and filtering a message or execution listing accepts.
 */
export interface PageOptions {
  before?: number
  limit?: number
  query?: string
}

/**
 * The Rust runtime's operations the renderer can reach through IPC.
 */
export interface DesktopRuntime {
  instanceStatus: () => Promise<unknown>
  setup: (input: unknown) => Promise<unknown>
  login: (input: unknown) => Promise<unknown>
  session: () => Promise<unknown>
  logout: () => Promise<void>
  listenerProblems: () => Promise<unknown>

  inboxesList: () => Promise<WireInbox[]>
  inboxCreate: (name: string, address: string) => Promise<WireInbox>

  messagesList: (before?: number, limit?: number, inboxId?: string, viewId?: string, query?: string) => Promise<WireMessageSummary[]>
  messagesSearch: (query: string, before?: number, limit?: number) => Promise<WireMessageSummary[]>
  messageGet: (id: string) => Promise<WireMessageDetail>
  messageRaw: (id: string) => Promise<Uint8Array>
  messageHtmlCheck: (id: string) => Promise<WireCompatibilityReport>
  messageSpamEngines: (id: string) => Promise<ActiveSpamEngine[]>
  messageSpamCheck: (id: string, engineId: string) => Promise<WireSpamCheck>
  messageLinkCheck: (id: string) => Promise<unknown>
  messageLinkCheckStart: (id: string) => Promise<unknown>
  messagesLinkCheck: (input: unknown) => Promise<unknown>
  messageAttachment: (id: string, index: number) => Promise<Buffer>
  messageDelete: (id: string) => Promise<void>
  messagesSetSeen: (input: unknown) => Promise<{ changed: number }>
  messagesCopy: (input: unknown) => Promise<{ copied: number }>
  messagesSetFlags: (input: unknown) => Promise<{ changed: number }>
  messagesMove: (input: unknown) => Promise<unknown>
  messagesTrash: (input: unknown) => Promise<unknown>

  trashMessages: (before?: number, limit?: number, query?: string) => Promise<unknown>
  trashEmpty: () => Promise<unknown>

  foldersList: () => Promise<unknown>
  folderCreate: (input: unknown) => Promise<unknown>
  folderUpdate: (id: string, input: unknown) => Promise<unknown>
  folderDelete: (id: string) => Promise<void>
  folderMessages: (id: string, before?: number, limit?: number, query?: string) => Promise<unknown>

  viewsList: () => Promise<unknown>
  viewSave: (input: unknown) => Promise<unknown>
  viewDelete: (id: string) => Promise<void>

  personasList: () => Promise<unknown>
  personaGet: (id: string) => Promise<unknown>
  personaCreate: (input: unknown) => Promise<unknown>
  personaUpdate: (id: string, input: unknown) => Promise<unknown>
  personaSetEnabled: (id: string, enabled: boolean) => Promise<unknown>
  personaDelete: (id: string) => Promise<void>
  personaValidate: (script: string) => Promise<unknown>
  personaMessages: (id: string, before?: number, limit?: number, query?: string) => Promise<unknown>
  personaExecutions: (id: string, before?: number, limit?: number) => Promise<unknown>
  personaExecution: (id: string, execution: string) => Promise<unknown>

  imapServerGet: () => Promise<unknown>
  imapAccountsList: () => Promise<unknown>
  imapAccountGet: (id: string) => Promise<unknown>
  imapAccountCreate: (input: unknown) => Promise<unknown>
  imapAccountUpdate: (id: string, input: unknown) => Promise<unknown>
  imapAccountDelete: (id: string) => Promise<void>
  imapAccountRegenerate: (id: string) => Promise<unknown>
  imapAccountRestore: (id: string) => Promise<unknown>
  imapFolderCreate: (account: string, input: unknown) => Promise<unknown>
  imapFolderUpdate: (account: string, folder: string, input: unknown) => Promise<unknown>
  imapFolderDelete: (account: string, folder: string) => Promise<void>

  mcpServerGet: () => Promise<unknown>
  accessTokensList: () => Promise<unknown>
  accessTokenCreate: (input: unknown) => Promise<unknown>
  accessTokenDelete: (id: string) => Promise<void>

  usersList: () => Promise<unknown>
  userCreate: (input: unknown) => Promise<unknown>
  userUpdate: (id: string, input: unknown) => Promise<unknown>
  userDelete: (id: string) => Promise<void>

  scopesList: () => Promise<unknown>
  scopeSave: (input: unknown) => Promise<unknown>
  scopeDelete: (id: string) => Promise<void>
  scopePreview: (input: unknown) => Promise<unknown>
  scopeAssignmentsList: (id: string) => Promise<unknown>
  scopeAssign: (account: string, scope: string) => Promise<void>
  scopeAssignmentRemove: (account: string, scope: string) => Promise<void>

  queryValidate: (query: string) => Promise<unknown>

  smtpServerGet: () => Promise<unknown>
  smtpAccessesList: () => Promise<unknown>
  smtpAccessCreate: (input: unknown) => Promise<unknown>
  smtpAccessRegenerate: (id: string) => Promise<unknown>
  smtpAccessUpdate: (id: string, input: unknown) => Promise<unknown>
  smtpAccessDelete: (id: string) => Promise<void>

  spamEnginesList: () => Promise<unknown>
  spamEngineUpdate: (id: string, input: unknown) => Promise<unknown>
  spamEngineInstall: (id: string, version: string) => Promise<unknown>
  spamEngineRemove: (id: string) => Promise<unknown>
  spamEngineRemoveVersion: (id: string, version: string) => Promise<unknown>
  spamEngineValidateRules: (id: string, version: string) => Promise<unknown>

  logsOverview: () => Promise<unknown>
  logsEntries: (input: unknown) => Promise<unknown>
  logsFile: (input: unknown) => Promise<Uint8Array>
  logsReport: (input: unknown) => Promise<unknown>
  logsReportArchive: (input: unknown) => Promise<Uint8Array>
  logsDismissCrash: (source: unknown) => Promise<void>

  outboundPolicy: () => Promise<unknown>
  outboundList: () => Promise<unknown>
  outboundGet: (id: string) => Promise<unknown>
  outboundCreate: (input: unknown) => Promise<unknown>
  outboundUpdate: (id: string, input: unknown) => Promise<unknown>
  outboundSetEnabled: (id: string, enabled: boolean) => Promise<unknown>
  outboundDelete: (id: string) => Promise<void>
  outboundTest: (id: string) => Promise<unknown>
  outboundTestDraft: (input: unknown, id?: string | null) => Promise<unknown>

  routingList: (scope: string) => Promise<unknown>
  routingCreate: (scope: string, input: unknown) => Promise<unknown>
  routingUpdate: (id: string, input: unknown) => Promise<unknown>
  routingDelete: (id: string) => Promise<void>

  deliveriesList: (options: unknown) => Promise<unknown>
  deliveryGet: (id: string) => Promise<unknown>
  deliveryRetry: (id: string) => Promise<unknown>
  messageDeliveries: (message: string) => Promise<unknown>
}
