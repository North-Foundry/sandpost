import type {
  LoginInput,
  MessageFlagOperation,
  MessageFlags,
  MessageListOptions,
  SetupInput
} from './contracts'
import type {
  WireAccount,
  WireConnectionTestResult,
  WireImapAccount,
  WireImapAccountInput,
  WireImapAccountUpdate,
  WireImapFolderInput,
  WireImapLocalFolder,
  WireImapServer,
  WireInbox,
  WireIssuedImapCredentials,
  WireAccessToken,
  WireAccessTokenInput,
  WireIssuedAccessToken,
  WireMcpServer,
  WireIssuedSmtpCredentials,
  WireBulkLinkCheckResult,
  WireCompatibilityReport,
  WireSpamCheck,
  WireLinkCheckReport,
  WireListenerProblem,
  WireMessageDetail,
  WireMessageSummary,
  WireOutboundDelivery,
  WireOutboundDeliveryDetail,
  WireOutboundDeliveryListOptions,
  WireOutboundPolicy,
  WirePersona,
  WirePersonaExecution,
  WirePersonaScriptValidation,
  WireQueryValidation,
  WireRoutingAction,
  WireRoutingActionInput,
  WireScope,
  WireSessionUser,
  WireSmtpAccess,
  WireSmtpAccessInput,
  WireSmtpAccessUpdate,
  WireSmtpOutbound,
  WireSmtpOutboundInput,
  WireSmtpServer,
  WireView,
  WireWebFolder
} from './wire'
import type { ActiveSpamEngine, SpamRulesValidation } from './contracts'
import type { LogHour, LogOverview, LogPage, LogReport, LogSource } from './logs'
import type { WireSpamEngineDetails, WireSpamEngineSettings } from './spamEngines'

/**
 * Events delivered by the isolated Electron preload bridge.
 */
export type WireDesktopEvent =
  | { type: 'ready' | 'resync' | 'disconnected' }
  | { type: 'message', id: string, seq: number }

/**
 * Commands of the native menu that the interface carries out.
 */
export type DesktopMenuCommand =
  | 'settings' | 'search'
  | 'new-smart-folder' | 'new-address-inbox' | 'new-folder' | 'new-persona'
  | 'go-inbox' | 'go-trash' | 'go-imap' | 'go-access-tokens' | 'go-users' | 'go-scopes' | 'go-smtp-access' | 'go-smtp-outbound' | 'go-spam' | 'go-logs'
  | 'message-mark-seen' | 'message-mark-unseen' | 'message-flag' | 'message-unflag'
  | 'message-check-links' | 'message-download' | 'message-move-inbox' | 'message-trash' | 'message-delete'

/**
 * What the native menu shows: its language and the commands that can run now.
 */
export interface DesktopMenuState {
  locale: string,
  commands: DesktopMenuCommand[]
}

/**
 * What happens at login: nothing, the server alone, or the server and the window.
 */
export const LOGIN_STARTS = ['off', 'background', 'window'] as const
export type LoginStart = typeof LOGIN_STARTS[number]

/**
 * What the user chooses about the desktop app while its window is not there.
 */
export interface BackgroundChoices {
  /**
   * Whether SMTP, IMAP and HTTP go on after the app quits.
   */
  keepRunning: boolean,

  /**
   * How Sandpost starts at login; `background` needs `keepRunning`.
   */
  loginStart: LoginStart
}

/**
 * The choices as they are, and what the interface still has to say about them.
 */
export interface BackgroundState extends BackgroundChoices {
  /**
   * Whether the user has answered the questions of the first start.
   */
  welcomed: boolean
}

/**
 * Narrow renderer API exposed by Electron's context-isolated preload.
 */
export interface SandpostDesktopBridge {
  runtime: 'electron',

  /**
   * `inset` when native window controls are drawn over the top-left of the renderer.
   */
  titleBar?: 'inset' | 'native',

  /**
   * Whether this is the first window since the app started; macOS can close it and open another.
   */
  firstWindow?: boolean,
  preview?: SandpostEmailPreviewBridge,
  logs?: {
    /**
     * Write an unexpected error of the interface in the app's log.
     */
    report(message: string, stack?: string): Promise<void>
  },
  menu?: {
    /**
     * Report the interface's language and available commands to the native menu.
     */
    update(state: DesktopMenuState): Promise<void>,

    /**
     * Receive the commands chosen in the native menu; returns how to stop.
     */
    subscribe(listener: (command: DesktopMenuCommand) => void): () => void
  },
  window?: {
    /**
     * Bring the application window forward, restoring it when minimized.
     */
    show(): Promise<void>,

    /**
     * Size the interface; 1 is its normal size.
     */
    setZoom(factor: number): Promise<void>
  },
  background?: {
    /**
     * Read the choices about running in the background; null where the app cannot.
     */
    get(): Promise<BackgroundState | null>,

    /**
     * Choose whether the server goes on after the app quits.
     */
    setKeepRunning(enabled: boolean): Promise<BackgroundState | null>,

    /**
     * Choose how Sandpost starts at login.
     */
    setLoginStart(choice: LoginStart): Promise<BackgroundState | null>,

    /**
     * Save the answers given at the first start, which are then not asked again.
     */
    welcome(choices: BackgroundChoices): Promise<BackgroundState | null>
  },

  /**
   * Read whether initial setup is complete and whether a setup key is required.
   */
  instanceStatus(): Promise<{ initialized: boolean, setupKeyRequired: false }>,

  /**
   * Create the initial owner using the temporary bootstrap authorization.
   */
  setup(input: SetupInput): Promise<void>,

  /**
   * Authenticate the supplied credentials and return the signed-in user.
   */
  login(input: LoginInput): Promise<WireSessionUser>,

  /**
   * Read the current session, returning null when it is no longer authenticated.
   */
  session(): Promise<WireSessionUser | null>,

  /**
   * End the current authenticated session.
   */
  logout(): Promise<void>,

  /**
   * List the services waiting for their address.
   */
  listenerProblems(): Promise<WireListenerProblem[]>,
  inboxes: {
    /**
     * List the records available through this client method.
     */
    list(): Promise<WireInbox[]>,

    /**
     * Create a record from the supplied input.
     */
    create(name: string, address: string): Promise<WireInbox>
  },
  folders: {
    /**
     * List the records available through this client method.
     */
    list(): Promise<WireWebFolder[]>,

    /**
     * Create a record from the supplied input.
     */
    create(input: {
      name: string,
      icon?: string | null,
      exposedAccounts?: string[]
    }): Promise<WireWebFolder>,

    /**
     * Apply the supplied changes to the selected record.
     */
    update(
      id: string,
      input: { name: string, icon?: string | null, exposedAccounts?: string[] }
    ): Promise<WireWebFolder>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>,

    /**
     * Fetch message summaries and convert each wire row to the frontend contract.
     */
    listMessages(
      id: string,
      options?: { before?: number, limit?: number, query?: string }
    ): Promise<WireMessageSummary[]>
  },
  views: {
    /**
     * List the records available through this client method.
     */
    list(): Promise<WireView[]>,

    /**
     * Save the supplied  definition.
     */
    save(input: WireView): Promise<WireView>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>
  },
  messages: {
    /**
     * List the records available through this client method.
     */
    list(options?: MessageListOptions): Promise<WireMessageSummary[]>,

    /**
     * Search messages and return matching summaries.
     */
    search(
      query: string,
      before?: number,
      limit?: number
    ): Promise<WireMessageSummary[]>,

    /**
     * Set the Seen flag for the selected messages and return the number changed.
     */
    setSeen(input: {
      identifiers: string[],
      seen: boolean
    }): Promise<{ changed: number }>,

    /**
     * Copy the selected messages to the requested folder.
     */
    copy(input: {
      identifiers: string[],
      folderIdentifier: string | null
    }): Promise<{ copied: number }>,

    /**
     * Apply the requested flag operation to the selected messages.
     */
    setFlags(input: {
      identifiers: string[],
      operation: MessageFlagOperation,
      flags: MessageFlags
    }): Promise<{ changed: number }>,

    /**
     * Retrieve the record identified by the supplied ID.
     */
    get(id: string): Promise<WireMessageDetail>,

    /**
     * Perform the get raw operation.
     */
    getRaw(id: string): Promise<Uint8Array>,

    /**
     * Check the message's original HTML against email client support data.
     */
    htmlCheck(id: string): Promise<WireCompatibilityReport>,

    /**
     * List the spam engines that would check the message (`messages:spam-engines`).
     */
    spamEngines(id: string): Promise<ActiveSpamEngine[]>,

    /**
     * Check the message with one of those engines (`messages:spam-check`).
     */
    spamCheck(id: string, engineId: string): Promise<WireSpamCheck>,

    /**
     * Read the message's stored link check without starting one.
     */
    linkCheck(id: string): Promise<WireLinkCheckReport>,

    /**
     * Start, or join, a background check of the message's links.
     */
    linkCheckStart(id: string): Promise<WireLinkCheckReport>,

    /**
     * Start background link checks of up to 256 messages.
     */
    checkLinks(input: { identifiers: string[] }): Promise<WireBulkLinkCheckResult>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>,

    /**
     * Move the selected messages to the requested folder.
     */
    move(input: {
      identifiers: string[],
      folderIdentifier: string | null
    }): Promise<{ moved: number }>,

    /**
     * Move the selected messages to Trash.
     */
    trash(input: { identifiers: string[] }): Promise<{ trashed: number }>,

    /**
     * Perform the get attachment operation.
     */
    getAttachment(id: string, index: number): Promise<Uint8Array>
  },
  trash: {
    /**
     * Fetch message summaries and convert each wire row to the frontend contract.
     */
    listMessages(options?: {
      before?: number,
      limit?: number,
      query?: string
    }): Promise<WireMessageSummary[]>,

    /**
     * Permanently remove messages currently held in Trash and return the removed count.
     */
    empty(): Promise<{ deleted: number }>
  },
  clipboard: {
    /**
     * Write the supplied text to the system clipboard.
     */
    writeText(text: string): Promise<void>
  },
  events: {
    /**
     * Subscribe to runtime events and return a function that removes the subscription.
     */
    subscribe(listener: (event: WireDesktopEvent) => void): Promise<() => void>
  },
  imap: SandpostDesktopImapBridge,

  /**
   * The user's access tokens and the address of the MCP endpoint (`access-tokens:*`).
   */
  accessTokens: {
    /**
     * Read where programs reach the MCP endpoint.
     */
    server(): Promise<WireMcpServer>,

    /**
     * List the user's access tokens.
     */
    list(): Promise<WireAccessToken[]>,

    /**
     * Create an access token; only this call returns its secret.
     */
    create(input: WireAccessTokenInput): Promise<WireIssuedAccessToken>,

    /**
     * Delete one of the user's access tokens.
     */
    delete(id: string): Promise<void>
  },

  /**
   * Persona management; absent in preloads that predate Personas.
   */
  personas?: SandpostDesktopPersonaBridge,
  admin: SandpostDesktopAdminBridge
}

/**
 * Persona operations of the native runtime, exchanging the shared Rust wire DTOs.
 */
export interface SandpostDesktopPersonaBridge {
  /**
   * List the caller's own Personas.
   */
  list(): Promise<WirePersona[]>,

  /**
   * Read one Persona.
   */
  get(id: string): Promise<WirePersona>,

  /**
   * Create a Persona owned by the caller.
   */
  create(input: { name: string, address: string, icon?: string | null, script: string, enabled: boolean }): Promise<WirePersona>,

  /**
   * Replace the caller's own Persona definition.
   */
  update(id: string, input: { name: string, address: string, icon?: string | null, script: string, enabled: boolean }): Promise<WirePersona>,

  /**
   * Enable or disable a Persona.
   */
  setEnabled(id: string, enabled: boolean): Promise<WirePersona>,

  /**
   * Delete a Persona and its history.
   */
  delete(id: string): Promise<void>,

  /**
   * Validate PersonaScript without saving it.
   */
  validate(script: string): Promise<WirePersonaScriptValidation>,

  /**
   * List readable mail addressed to a Persona.
   */
  messages(id: string, options?: { before?: number, limit?: number, query?: string }): Promise<WireMessageSummary[]>,

  /**
   * List a Persona's visible executions.
   */
  executions(id: string, options?: { before?: number, limit?: number }): Promise<WirePersonaExecution[]>,

  /**
   * Read one execution with its recorded steps.
   */
  execution(id: string, executionId: string): Promise<WirePersonaExecution>
}

/**
 * Native preview capability; coordinates are CSS pixels relative to the app viewport.
 */
export interface SandpostEmailPreviewBridge {
  /**
   * Display the supplied email in the native preview.
   */
  show(input: { id: string, html: string }): Promise<void>,

  /**
   * Update the visible part of the native preview, how much of the email is scrolled out above it,
   * the room for a docked inspector, and the active theme.
   */
  layout(input: {
    id: string,
    preview: EmailPreviewRectangle | null,
    offset: number,
    devtools: EmailPreviewRectangle | null,
    theme: 'light' | 'dark'
  }): Promise<void>,

  /**
   * Set whether the email's inspector is open, and whether it is docked in the app or in a window of
   * its own; an open one moves without restarting.
   */
  inspect(input: { id: string, open: boolean, placement: 'docked' | 'window' }): Promise<void>,

  /**
   * Bring the inspector's own window to the front.
   */
  reveal(id: string): Promise<void>,

  /**
   * Release native preview resources for the email identifier.
   */
  release(id: string): Promise<void>,

  /**
   * Subscribe to runtime events and return a function that removes the subscription.
   */
  subscribe(
    listener: (state: {
      id: string,
      open: boolean,
      ready?: boolean,
      error?: string
    }) => void
  ): () => void,

  /**
   * Subscribe to the link under the pointer or keyboard focus in the native preview; `url` is
   * null when no link is targeted. The email document runs no script for this.
   */
  subscribeLinks?(
    listener: (event: { id: string, url: string | null }) => void
  ): () => void,

  /**
   * Subscribe to the distances, in CSS pixels, by which the user scrolls inside the native preview:
   * the panel around it moves instead.
   */
  subscribeScroll?(
    listener: (event: { id: string, distance: number }) => void
  ): () => void,

  /**
   * Show a stored link result next to the targeted link above the native preview, or hide it.
   */
  linkPopover?(input: {
    id: string,
    popover: EmailPreviewLinkPopover | null
  }): Promise<void>
}

/**
 * Localized, plain-text content of the native link result popover.
 */
export interface EmailPreviewLinkPopover {
  tone: 'success' | 'destructive' | 'warning' | 'muted',
  title: string,
  status: string,
  explanation: string,
  destination: string | null,
  checked: string
}

export interface EmailPreviewRectangle {
  x: number,
  y: number,
  width: number,
  height: number
}

/**
 * The signed-in user's IMAP accounts, each operation on its own validated IPC channel.
 */
export interface SandpostDesktopImapBridge {
  /**
   * Read the IMAP server connection details.
   */
  server(): Promise<WireImapServer>,

  /**
   * List the records available through this client method.
   */
  list(): Promise<WireImapAccount[]>,

  /**
   * Retrieve the record identified by the supplied ID.
   */
  get(id: string): Promise<WireImapAccount>,

  /**
   * Create a record from the supplied input.
   */
  create(input: WireImapAccountInput): Promise<WireIssuedImapCredentials>,

  /**
   * Apply the supplied changes to the selected record.
   */
  update(id: string, input: WireImapAccountUpdate): Promise<WireImapAccount>,

  /**
   * Delete the record identified by the supplied ID.
   */
  delete(id: string): Promise<void>,

  /**
   * Issue a replacement credential and invalidate the previous password.
   */
  regenerate(id: string): Promise<WireIssuedImapCredentials>,

  /**
   * Restore messages hidden by mail-client expunges and return the restored count.
   */
  restore(id: string): Promise<{ restored: number }>,
  folders: {
    /**
     * Create a record from the supplied input.
     */
    create(
      accountId: string,
      input: WireImapFolderInput
    ): Promise<WireImapLocalFolder>,

    /**
     * Apply the supplied changes to the selected record.
     */
    update(
      accountId: string,
      folderId: string,
      input: WireImapFolderInput
    ): Promise<WireImapLocalFolder>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(accountId: string, folderId: string): Promise<void>
  }
}

/**
 * Administration operations, each forwarded over its own validated IPC channel.
 */
export interface SandpostDesktopAdminBridge {
  smtp: {
    /**
     * Read the IMAP server connection details.
     */
    server(): Promise<WireSmtpServer>,

    /**
     * List the records available through this client method.
     */
    list(): Promise<WireSmtpAccess[]>,

    /**
     * Create a record from the supplied input.
     */
    create(input: WireSmtpAccessInput): Promise<WireIssuedSmtpCredentials>,

    /**
     * Issue a replacement credential and invalidate the previous password.
     */
    regenerate(id: string): Promise<WireIssuedSmtpCredentials>,

    /**
     * Apply the supplied changes to the selected record.
     */
    update(id: string, input: WireSmtpAccessUpdate): Promise<WireSmtpAccess>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>
  },
  scopes: {
    /**
     * List the records available through this client method.
     */
    list(): Promise<WireScope[]>,

    /**
     * Save the supplied  definition.
     */
    save(input: WireScope): Promise<WireScope>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>,

    /**
     * Preview messages matching the supplied scope definition.
     */
    preview(input: {
      parent: string | null,
      filter: string,
      limit: number
    }): Promise<WireMessageSummary[]>,

    /**
     * List user identifiers assigned to the selected scope.
     */
    assignments(scopeId: string): Promise<string[]>,

    /**
     * Assign the user to the selected scope.
     */
    assign(scopeId: string, userId: string): Promise<void>,

    /**
     * Remove the user from the selected scope.
     */
    unassign(scopeId: string, userId: string): Promise<void>
  },
  users: {
    /**
     * List the records available through this client method.
     */
    list(): Promise<WireAccount[]>,

    /**
     * Create a record from the supplied input.
     */
    create(input: {
      name: string,
      email: string,
      password: string,
      role: string,
      mail_access: string
    }): Promise<WireAccount>,

    /**
     * Apply the supplied changes to the selected record.
     */
    update(
      id: string,
      input: {
        name?: string,
        password?: string,
        role?: string,
        mail_access?: string
      }
    ): Promise<WireAccount>,

    /**
     * Delete the record identified by the supplied ID.
     */
    delete(id: string): Promise<void>
  },

  /**
   * Spam engine administration; absent in preloads that predate it.
   */
  spam?: SandpostDesktopSpamBridge,

  /**
   * Log files; absent in preloads that predate them.
   */
  logs?: SandpostDesktopLogBridge,

  /**
   * SMTP Outbound administration; absent in preloads that predate outbound delivery.
   */
  outbound?: SandpostDesktopOutboundBridge,

  /**
   * Scope routing actions; absent in preloads that predate outbound delivery.
   */
  routing?: SandpostDesktopRoutingBridge,

  /**
   * Outbound delivery jobs; absent in preloads that predate outbound delivery.
   */
  deliveries?: SandpostDesktopDeliveryBridge,

  /**
   * Validate a query and return any compiler diagnostic.
   */
  validateQuery(query: string): Promise<WireQueryValidation>
}

/**
 * Log file operations, each on its own `sandpost:admin:logs:*` IPC channel.
 */
export interface SandpostDesktopLogBridge {
  /**
   * List the logs and the crashes nobody has dismissed (`admin:logs:overview`).
   */
  overview(): Promise<LogOverview>,

  /**
   * Read a page of an hour's entries (`admin:logs:entries`).
   */
  entries(query: Record<string, string | number | undefined>): Promise<LogPage>,

  /**
   * Read an hour's log as it is on disk (`admin:logs:file`).
   */
  file(file: LogHour & { source: LogSource }): Promise<Uint8Array>,

  /**
   * Show a report without personal data (`admin:logs:report`).
   */
  report(hour: LogHour): Promise<LogReport>,

  /**
   * Read the same report as a zip archive (`admin:logs:report-archive`).
   */
  reportArchive(hour: LogHour): Promise<Uint8Array>,

  /**
   * Forget the last crash of a source (`admin:logs:dismiss-crash`).
   */
  dismissCrash(source: LogSource): Promise<void>,

  /**
   * Open an issue of the project in the system's browser (`admin:logs:open-issue`).
   */
  openIssue(issue: { title: string, body: string }): Promise<void>
}

/**
 * Spam engine operations, each on its own `sandpost:admin:spam:*` IPC channel.
 */
export interface SandpostDesktopSpamBridge {
  /**
   * List the engines, their versions and their state (`admin:spam:list`).
   */
  list(): Promise<WireSpamEngineDetails[]>,

  /**
   * Turn an engine on or off and choose its version and its rules (`admin:spam:update`).
   */
  update(id: string, input: WireSpamEngineSettings): Promise<WireSpamEngineDetails>,

  /**
   * Start downloading a version or its update (`admin:spam:install`).
   */
  install(id: string, version: string): Promise<WireSpamEngineDetails>,

  /**
   * Delete every version of an engine, keeping the user's rules (`admin:spam:remove`).
   */
  remove(id: string): Promise<WireSpamEngineDetails>,

  /**
   * Delete one version of an engine (`admin:spam:remove-version`).
   */
  removeVersion(id: string, version: string): Promise<WireSpamEngineDetails>,

  /**
   * Let a downloaded version check the rules it would use now (`admin:spam:validate-rules`).
   */
  validateRules(id: string, version: string): Promise<SpamRulesValidation>,

  /**
   * Open a folder of the user's rules in the file manager (`admin:spam:open-rules`).
   */
  openRules(id: string, version: string | null): Promise<void>
}

/**
 * SMTP Outbound operations, each on its own `sandpost:admin:outbound:*` IPC channel.
 */
export interface SandpostDesktopOutboundBridge {
  /**
   * Read the instance-wide outbound policy (`admin:outbound:policy`).
   */
  policy(): Promise<WireOutboundPolicy>,

  /**
   * List SMTP Outbounds (`admin:outbound:list`).
   */
  list(): Promise<WireSmtpOutbound[]>,

  /**
   * Read one SMTP Outbound (`admin:outbound:get`).
   */
  get(id: string): Promise<WireSmtpOutbound>,

  /**
   * Create an SMTP Outbound (`admin:outbound:create`).
   */
  create(input: WireSmtpOutboundInput): Promise<WireSmtpOutbound>,

  /**
   * Replace an SMTP Outbound (`admin:outbound:update`).
   */
  update(id: string, input: WireSmtpOutboundInput): Promise<WireSmtpOutbound>,

  /**
   * Enable or disable an SMTP Outbound (`admin:outbound:enabled`).
   */
  setEnabled(id: string, enabled: boolean): Promise<WireSmtpOutbound>,

  /**
   * Delete an SMTP Outbound (`admin:outbound:delete`).
   */
  delete(id: string): Promise<void | null>,

  /**
   * Test a stored SMTP Outbound (`admin:outbound:test`).
   */
  test(id: string): Promise<WireConnectionTestResult>,

  /**
   * Test unsaved settings, reusing the stored password of `id` (`admin:outbound:test-draft`).
   */
  testDraft(input: WireSmtpOutboundInput, id: string | null): Promise<WireConnectionTestResult>
}

/**
 * Scope routing action operations, each on its own `sandpost:admin:routing:*` IPC channel.
 */
export interface SandpostDesktopRoutingBridge {
  /**
   * List the routing actions of a scope (`admin:routing:list`).
   */
  list(scopeId: string): Promise<WireRoutingAction[]>,

  /**
   * Add a routing action to a scope (`admin:routing:create`).
   */
  create(scopeId: string, input: WireRoutingActionInput): Promise<WireRoutingAction>,

  /**
   * Replace a routing action (`admin:routing:update`).
   */
  update(id: string, input: WireRoutingActionInput): Promise<WireRoutingAction>,

  /**
   * Delete a routing action (`admin:routing:delete`).
   */
  delete(id: string): Promise<void | null>
}

/**
 * Outbound delivery operations, each on its own `sandpost:admin:deliveries:*` IPC channel.
 */
export interface SandpostDesktopDeliveryBridge {
  /**
   * List deliveries newest first (`admin:deliveries:list`).
   */
  list(options: WireOutboundDeliveryListOptions): Promise<WireOutboundDelivery[]>,

  /**
   * Read one delivery with its attempts (`admin:deliveries:get`).
   */
  get(id: string): Promise<WireOutboundDeliveryDetail>,

  /**
   * Schedule a failed delivery again (`admin:deliveries:retry`).
   */
  retry(id: string): Promise<WireOutboundDelivery>,

  /**
   * List the deliveries of one readable message (`admin:deliveries:message`).
   */
  message(messageId: string): Promise<WireOutboundDelivery[]>
}

/**
 * Check the preload marker and callable bridge surface before selecting it.
 */
export function isSandpostDesktopBridge(
  value: unknown
): value is SandpostDesktopBridge {
  if (!value || typeof value !== 'object') return false
  const bridge = value as Partial<SandpostDesktopBridge>
  return bridge.runtime === 'electron' &&
    typeof bridge.instanceStatus === 'function' &&
    typeof bridge.setup === 'function' &&
    typeof bridge.login === 'function' &&
    typeof bridge.session === 'function' &&
    typeof bridge.logout === 'function' &&
    typeof bridge.inboxes?.list === 'function' &&
    typeof bridge.inboxes.create === 'function' &&
    typeof bridge.views?.list === 'function' &&
    typeof bridge.views.save === 'function' &&
    typeof bridge.views.delete === 'function' &&
    typeof bridge.folders?.list === 'function' &&
    typeof bridge.folders.create === 'function' &&
    typeof bridge.folders.update === 'function' &&
    typeof bridge.folders.delete === 'function' &&
    typeof bridge.folders.listMessages === 'function' &&
    typeof bridge.messages?.list === 'function' &&
    typeof bridge.messages.search === 'function' &&
    typeof bridge.messages.setSeen === 'function' &&
    typeof bridge.messages.copy === 'function' &&
    typeof bridge.messages.setFlags === 'function' &&
    typeof bridge.messages.get === 'function' &&
    typeof bridge.messages.getRaw === 'function' &&
    typeof bridge.messages.htmlCheck === 'function' &&
    typeof bridge.messages.spamEngines === 'function' &&
    typeof bridge.messages.spamCheck === 'function' &&
    typeof bridge.messages.linkCheck === 'function' &&
    typeof bridge.messages.linkCheckStart === 'function' &&
    typeof bridge.messages.checkLinks === 'function' &&
    typeof bridge.messages.delete === 'function' &&
    typeof bridge.messages.move === 'function' &&
    typeof bridge.messages.trash === 'function' &&
    typeof bridge.trash?.listMessages === 'function' &&
    typeof bridge.trash.empty === 'function' &&
    typeof bridge.messages.getAttachment === 'function' &&
    typeof bridge.clipboard?.writeText === 'function' &&
    typeof bridge.events?.subscribe === 'function' &&
    typeof bridge.accessTokens?.list === 'function' &&
    typeof bridge.imap?.list === 'function' &&
    typeof bridge.imap.folders?.create === 'function' &&
    typeof bridge.admin?.smtp?.list === 'function' &&
    typeof bridge.admin.scopes?.preview === 'function' &&
    typeof bridge.admin.users?.list === 'function' &&
    typeof bridge.admin.validateQuery === 'function'

}

declare global {
  interface Window {
    sandpost?: SandpostDesktopBridge
  }
}
