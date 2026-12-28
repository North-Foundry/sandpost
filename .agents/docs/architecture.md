# Architecture

Sandpost captures development mail through SMTP, stores authoritative state in SQLite,
and exposes authenticated HTTP and IMAP. Browser and Electron share Vue; Electron
embeds Rust through a Node-API addon. No external database, queue, or cache is required.

## Ownership and boundaries

- **SQLite is authoritative:** users/roles/mail access, scopes/assignments/Views,
  SMTP accesses, IMAP accounts/mailboxes/UIDs/flags/placements, mail facts/raw
  MIME, user deletions, and search outbox. Credentials store hashes only. All mail
  belongs to one pool, without SMTP partitions.
- **Tantivy is disposable:** derived search candidates, recoverable from SQLite;
  never authoritative for access, and stores no raw MIME or attachment binaries.
- **SMTP access:** global administrator-managed submission credential for an
  external application; unrelated to users, scopes, or mail visibility.
- **IMAP account:** user-owned credential bounded by current owner access. Mirror
  shares primary organization, flags, copies and deletion; Independent retains its own
  organization and history. COPY/MOVE share physical content. Mode switching preserves
  dormant Independent state and revokes old sessions. EXPUNGE removes an occurrence;
  a final normal occurrence enters the active view's Trash. See [imap.md](imap.md).
- **Roles** grant authority; **mail access** (`All`/`Scoped`) grants visibility.
- **Link checks** are explicit, background, server-side verifications of a message's links;
  every reader may start single or bulk checks. Their results are authoritative SQLite state per physical message, shared by all readers.
  Scope assignments are role-less inherited query restrictions. Personal/shared
  **Views** organize/filter mail, never grant access.
- **SMTP Outbounds** are Owner-managed, instance-level connections to external SMTP servers;
  **routing actions** attach relay or forward delivery to one scope and reference one outbound.
  Delivery jobs are durable SQLite state; passwords are encrypted under a key file kept outside
  SQLite. Nothing leaves the sandbox until an Owner configures both. See [outbound.md](outbound.md).
- **Personas** are user-owned virtual recipients with installation-unique addresses that run a
  PersonaScript (wait, open, click) on readable mail addressed to them. They never grant access:
  every action is authorized against the owner's current access to the actual message. See
  [personas.md](personas.md).

| Crate | Responsibility |
| --- | --- |
| `sandpost-core` | Domain IDs/mail facts, users/roles/access, scopes/Views, SMTP accesses, IMAP accounts/mailbox sources/flags. |
| `sandpost-query` | Typed DSL, canonicalization, validation, exact evaluation. |
| `sandpost-storage` | Backend-independent capability traits, domain/DTO types and semantic errors; no SQL/driver. |
| `sandpost-storage-sqlite` | SQLx backend, schema/migrations, filter-to-SQL compiler; all storage capabilities. |
| `sandpost-search` | Tantivy schema, safe candidates, canonical verification, index lifecycle. |
| `sandpost-application` | Authentication/authorization, management, mail access/events, index coordination, Persona management and the durable Persona dispatcher, SMTP Outbound/routing management, routing policy and the durable outbound dispatcher; `SmtpAuthenticator`, `ImapService`, `MailListenerControl`. |
| `sandpost-mime` | I/O-free MIME facts/captured bytes; alternative/related selection, boundary recovery, `cid:`/`mid:` resolution, shared attachment transfer decoding for size/hash/download without charset conversion. |
| `sandpost-link-check` | Server-side link verification: I/O-free link extraction and normalization, public-address policy, HTTP/1.1 `HEAD`/`GET` checks over hyper/rustls with manual redirects, per-resolution address validation (no DNS rebinding), timeouts, concurrency limits and status classification; `visit` performs the same safe `GET` with a bounded body for Personas. No storage dependency. |
| `sandpost-persona-script` | PersonaScript lexer, typed syntax tree, parser with line/column diagnostics and limits, forward-jump program, interpreter over an `ActionHandler`; conditions compiled by `sandpost-query`; I/O-free HTML image discovery and link selection. No storage/HTTP/SMTP dependency. |
| `sandpost-smtp-outbound` | Outbound SMTP transport over `lettre`'s async client (tokio, rustls, system roots): DNS-pinned destination policy reusing the link checker's public-address rule, plain/enforced STARTTLS/implicit TLS, AUTH PLAIN/LOGIN, per-phase timeouts, one `RCPT TO` per recipient with individual outcomes, failure classification, connection tests and re-submission content preparation. No storage or routing policy. |
| `sandpost-html-check` | I/O-free email client compatibility check: html5ever/cssparser parsing, caniemail feature detection with unused-selector filtering, per-client scoring against the embedded MIT-licensed caniemail.com snapshot; never fetches remote stylesheets. |
| `sandpost-spam-check` | Common spam report and managed engines: descriptor of a package built by the `sandpost-spam-engine` repository, one child process per engine started on demand, protocol over standard input/output with time and size limits, restart after failures or when the user's rule files change, and validation of those rules. Also the engine catalog, compiled in and refreshed from the latest published release at startup, and installation: verified download, bounded extraction and a test start. No storage: `sandpost-application` authorizes the message, saves which engines, versions and rules to use, runs the enabled engines independently, and stops each after ten idle minutes. Not implemented: a signed catalog, connecting to an external server and MCP tool. |
| `sandpost-smtp` | Bounded `SmtpServer`: selected RFC 5321 behavior, SIZE/8BITMIME, AUTH PLAIN/LOGIN, STARTTLS/implicit TLS (rustls), enhanced status/trace fields; MIME parsing and `SessionHandler` delivery. |
| `sandpost-imap` | `ImapServer`: IMAP4rev1 framing/sessions/ENVELOPE/BODYSTRUCTURE/sections/SEARCH; IDLE, UIDPLUS, MOVE, UNSELECT, NAMESPACE, ID, CHILDREN, LITERAL-, SASL-IR, STARTTLS/implicit TLS. `ImapBackend` supplies accounts/mailboxes/UIDs/flags/access; no storage/search dependency. |
| `sandpost-web-api` | HTTP/session middleware/SSE/SPA hosting, embedded at build time or served from a directory. |
| `sandpost-mcp` | MCP endpoint over `rmcp` on the HTTP listener: token and origin checks, one permission gate, tools calling `AuthorizedApplication`, bounded waits. |
| `sandpost` | CLI/config/bootstrap/listeners, SMTP delivery and IMAP backend adapters, embedded runtime. |
| `sandpost-node` | Electron Node-API boundary. |
| `sandpost-logging` | Hourly log files written by a thread of their own, entry format, stack traces, panics, unclean exits and retention; see [logging.md](logging.md). |
| `sandpost-test-runner` | `smoke-test` verifies real-binary SMTP/HTTP/SSE/IMAP, SQLite/search, startup and restart with independent clients; `mail-burst full`/`tiny` generate finite or repeating SMTP traffic with fixed/random counts and pauses. Both share persistent SMTP sessions. |

Services/application and SQLite depend on the storage contract, never the reverse.
Bootstrap selects one `Arc<dyn Storage>`; SQLite is the sole implemented backend.
MIME/IMAP RFC scope/evidence live in their crates' `RFC-COVERAGE.md`; do not claim
universal RFC certification. Protocol/configuration details: [project.md](project.md)
and [imap.md](imap.md).

## Ingestion, search, and recovery

SMTP checks submitted size before prepending `Return-Path`/`Received`. One SQL
transaction stores mail/child facts and one durable outbox operation; SMTP accepts
after commit. Transport retries can create separate messages.

The worker reads pages of 64, coalesces up to 1024 operations for 64 distinct IDs
into one Tantivy commit, replaces each ID once from current SQL, then acknowledges
only that contiguous prefix. Polling is 10 ms; debounce is 50 ms of quiet, capped
at five seconds under continuous traffic. Remaining batches/shutdown drain without
another debounce. One indexing thread uses a 15 MB heap. Search is eventual.

Exact terms/Unicode trigrams yield safe candidates; approximate plans undergo
canonical fact evaluation. Boolean constants, supported numeric/attachment-presence
predicates and their AND/OR compositions use equivalent index plans without stored
body reads. Identity/revision are fast columns; canonical facts have no separately
duplicated attachment metadata or stored numeric copies. Raw HTML keeps DSL
substring/case/collection semantics, without relevance-token syntax. Short strings/
broad negations may scan widely. SQL hydration checks revision, current filters and
user deletions, refilling bounded sequence-keyset pages past rejected/missing rows.
Direct reads authorize facts/payload from one SQL snapshot. See
[query-language.md](query-language.md) and [scope-engine.md](scope-engine.md).

`CURRENT` names the durable generation. Startup validates schema/checksums and
replays pending work or rebuilds missing/corrupt/behind state. A process-exclusive
installation writer lock prevents competing acknowledgements. Rebuild streams SQL
during ingestion, replays through a cutoff, atomically publishes, then acknowledges;
later work remains pending and in-flight queries retain retired readers.
Only the installation writer acknowledges/prunes the durable outbox. Temporary
coordinators fence rebuilds against concurrent pruning, retrying or explicitly
failing under sustained acknowledgement churn.

Refresh events/SSE `ready` wait for a captured committed watermark via a watch
channel, then recheck visibility/session validity. SMTP waits only for SQL; direct
reads remain immediate. Index-worker failure stops supervised listeners. Shutdown
releases installation/Tantivy writer locks on successful completion even with surviving readers, allowing
native restart; closed writers reject mutations and wake pending waits.
During shutdown, supervision observes transport and indexing task completions
concurrently under one six-second drain deadline. A stalled HTTP event stream
cannot hide a sibling failure that finishes before the deadline.
HTTP shutdown cancels pending handlers and ends active response streams, including
SSE, so accepted connections do not retain application work after listeners stop.
Writer cleanup shares that absolute deadline and runs outside the async executor.
If independently retained work delays cleanup, shutdown reports a timeout; the
cleanup thread continues and retains installation ownership until the writer can
close safely. Synchronous work cannot be forcibly interrupted.
CLI `sandpost search status` reads SQL without the lock; offline `sandpost search
rebuild` requires it and fails during live runtime. Administrator HTTP rebuild
uses the running coordinator's writer gate. Full lifecycle: [storage.md](storage.md).

## Authorization and persistence

Mail access, assigned scopes with inherited filters, and personal filters govern
visibility for every role, including Owners; user deletions also apply per user.
Owners manage users/scopes/SMTP/shared Views/search; Members operate on visible
mail and personal Views/folders/IMAP accounts. Viewers cannot mutate mail, flags,
organization or configuration, including implicit Seen on message reads. `All` needs no
assignments; `Scoped` unions assigned scope/ancestor conjunctions and grants nothing
without assignments. Personal/View/ad hoc filters restrict results. Lists/search/
detail/raw/attachments/events share one composition; neither index documents nor
caller scope IDs authorize reads. Definitions and assignments are reread per
request; in-flight requests may finish using facts read earlier. Hash-bound sessions
invalidate old/racing logins after password changes. Only Owners may change roles, reset credentials or delete users.
Multiple Owners are supported; immediate storage transactions protect the final Owner. Full composition/admin contracts: [scope-engine.md](scope-engine.md).

Web deletion enters primary Trash; permanent deletion inserts a primary tombstone.
Independent references, public shares and other primary users retain physical mail. Reference-safe
collection follows final release, with cascades and durable index-outbox deletion.
Permission checks remain separate from retained organization. No active
message-to-scope ingest materialization exists.

File SQLite uses WAL, four read-only connections and one writer; in-memory storage
shares one connection. Initialization is async. Ordered migration names in
`migrations` must form an exact prefix matching physical schema; missing scripts
apply atomically, fresh databases apply all. Future changes append scripts;
unknown names/gaps/schema mismatches fail. Each execution records one positive batch for all
pending scripts; reopening without pending work creates none. Offline CLI status reports batches,
and rollback atomically reverses the latest batch without first applying pending scripts.
There is no separate schema version or `PRAGMA user_version`. Validated name-only histories upgrade
to batch 1; older incompatible pre-deployment formats still fail without resetting data.
The 46-script pre-release baseline creates current table definitions directly, with separate
trigger groups and no historical ALTERs or data backfills. Migration 0047 appends durable
remembered-session storage. Migration 0048 promotes legacy Admin users to Owners
and prevents new Admin values without rebuilding the users table. Migrations 0049–0050
append the per-message link check tables. All readers may start link checks. Migrations 0051–0053
append Personas, their executions and recorded execution steps. Migrations 0054–0059 append SMTP
Outbounds, scope routing actions, the routing queue, delivery jobs, their recipients and attempts. Earlier development sequences require
explicit database recreation; startup does not reset them.
See [storage.md](storage.md) and [backend-authoring.md](backend-authoring.md).

## Runtime and clients

The `sandpost` runtime keeps service assembly in `lifecycle/mod.rs`, HTTP request/stream
cancellation in `lifecycle/http/mod.rs`, search scheduling in `lifecycle/indexing/mod.rs`,
and coordinated task draining and cleanup in `lifecycle/supervision/mod.rs`.
Configuration, startup reporting, frontend proxying (`frontend_proxy`), offline
maintenance commands (`maintenance/`),
shared client connection hosts (`network/`), SMTP delivery/listener
(`smtp_delivery`, `smtp_listener/`), and the IMAP adapter/listener (`imap_backend/`,
`imap_listener/`) each retain their own modules; `main.rs` only installs tracing and
signals and dispatches commands. SMTP and IMAP certificates load before storage opens. Modules with child files keep their
implementation in `<module>/mod.rs` and unit tests alongside it in `tests.rs`;
test modules with children use `tests/mod.rs`. Real IMAP scenarios are grouped under
`imap_runtime_tests/` by capture, authorization, mailbox organization, modes,
subscriptions, smart-mailbox rights, and retention, with shared wire helpers.

HTTP serves the frontend embedded at compile time when present, otherwise only the API.
Embedding is the `embedded-frontend` feature, on by default in `sandpost`. `sandpost-node` turns it
off: the desktop app already ships the built frontend as files for its window and passes that
folder to `NativeRuntime.start`, so browsers get the same files and the app holds them once.
Optional `[frontend] proxy_url = "http://frontend:8080"` TOML configuration or
`--frontend-proxy-url http://frontend:8080` enables a frontend proxy in debug and
release builds; the CLI option overrides TOML. The URL is an HTTP or HTTPS origin
using a DNS name or IP address, with default ports 80 and 443 respectively, root
path only, and no credentials, query, or fragment. HTTPS validates the certificate
and hostname against the system trust store.
When configured, API routes remain on Rust and other HTTP and WebSocket traffic is
proxied upstream; an unavailable upstream returns 502. Without a proxy setting,
embedded assets are served when available and otherwise HTTP serves only the API.
Startup reports the configured target as `Frontend proxy`. The root
`sandpost-cli:dev` command uses Turbo to run the ordinary `dev` task concurrently
for Sandpost and its dependency graph, without depending on persistent tasks.
The shared `@sandpost/vite-plugin-hot-file` workspace (`packages/vite-plugin-hot-file`)
exports a TypeScript Vite plugin that finds the workspace root and atomically publishes its
actual origin as plain text to `.vite-hot-file` there. The frontend configuration
uses it for browser, mock and current desktop starts; other Vite configurations
can import the same package. The latest publication wins; normal shutdown removes
the file only if it still contains that server's origin. The crate-local `dev` command runs Cargo with
`--frontend-proxy-file ../../.vite-hot-file`; Rust reads the file
directly and waits up to 30 seconds for publication. The flag, field and reader
are compiled only with debug assertions; release rejects the flag.
`--frontend-proxy-url` is accepted in all profiles and overrides the file in
either argument order without reading or awaiting it. In debug, file contents
use the same origin validation and TOML override as the explicit URL. Proxy-file
discovery is never implicit. Ctrl+C stops both Turbo tasks; a failed task cancels
its sibling. Development HMR uses the backend URL without parsing process logs. The runtime has no external frontend-directory setting.

Environment and configuration-file parsing share typed configuration
validation across CLI and embedded runtime; `SANDPOST_CONFIG` selects the file and an explicitly named file must exist. `SANDPOST_DATA_DIRECTORY` overrides
`storage.data_directory`; an absent or blank file value selects the platform data
default. Relative file data paths resolve from the configuration file's directory.
`SANDPOST_DATABASE_PATH` overrides `storage.database_path`; the selected database
path resolves relative paths against the effective data directory,
preserves absolute paths, and defaults to `sandpost.sqlite3` inside that directory. The desktop
runtime takes no data-directory argument, while Electron keeps its separate userData
directory for browser preferences. On macOS the desktop runtime runs in a separate server process that can outlive the
app; elsewhere it runs in Electron's main process (see [project.md](project.md#running-in-the-background)). Embedding hosts can edit configuration values,
but startup rechecks TLS requirements, network IMAP plaintext opt-in, connection
limits, and advertised hosts before opening storage or binding listeners.

HTTP, SMTP, and IMAP bind addresses and ports follow environment, TOML, then default
precedence. SMTP listener settings are configuration-only and read-only through
management APIs and the interface; changing them requires a restart. IMAP can be
disabled without changing its stored accounts or mail. See [project.md](project.md)
for the complete TOML example and environment variable reference.

Setup is available iff SQLite has no Owner, regardless of non-owner accounts or
`instance.json`. Atomic owner creation preserves accounts/unique email, creates no
session. Browser `/api/v1/setup/authorize` exchanges the setup key for in-memory
setup authorization (10 minutes, maximum 64/oldest eviction, cleared on restart/
initialization); `setupKey` accepts either. Trusted Electron injects
the setup key via origin-checked IPC without exposing it to Vue. Separate metadata
is written after owner commit, never controls setup, and missing/malformed metadata
does not block initialized instances. Publication failure leaves setup locked.

`MailListenerControl` exposes read-only SMTP listener status from the runtime.
SMTP always binds the resolved configuration address; bind failure stops startup in the
CLI, while the desktop app opens and waits for the address (see [project.md](project.md)). Accept failures
are logged/skipped/retried; stopping acceptance releases the port before draining.
AUTH/TLS `auto` policies are reevaluated per bind: AUTH optional on loopback,
required elsewhere; with a certificate, TLS requires STARTTLS off loopback.
`SmtpAuthenticator` checks Argon2id, mechanisms/TLS, last use, enabled state and
unchanged credentials before every delivery. Read/write timeout is 300 s.
Envelope local-part spelling/case survives, domains fold; MIME address normalization
is separate. Blocking MIME work retains its connection lease until completion;
cancellation does not guarantee exactly-once external effects. External delivery is opt-in
through SMTP Outbounds ([outbound.md](outbound.md));
without TLS, credentials are clear text. Configuration: [project.md](project.md).

One IMAP listener serves personal accounts. `ImapService` authenticates/throttles,
revalidates each command and reconciles SQL membership against owner access AND
mailbox definition. Committed mail/visibility/account changes wake IDLE without
polling. TLS/mailbox/service contracts: [imap.md](imap.md).

Vue shares navigation/search/admin behavior. Browser uses HTTP; Electron uses
preload/trusted IPC/contextBridge/addon. Preserve sandboxing, renderer isolation,
trusted origins/restricted navigation and captured-HTML isolation. Search shortcuts
become canonical DSL before requests.

HTML email is shown in a script-free iframe as tall as the email, which scrolls with the
message panel. While the inspector is open, desktop shows it instead in an isolated native
`WebContentsView`, with DevTools in a window of their own or docked below the message, attached solely to that email target. Email has no Node/preload, a private nonpersistent session, deny-by-default
requests and enforced document policy. Trusted preview IPC supplies visible
rectangles and the scrolled distance; main converts zoom/bounds and scrolls the email's document to match,
while scrolling inside it is passed back to the panel. Native views hide for overlays/dragging/
clipping, with iframe browser/clipped fallback. Email target survives message
changes; closing inspector destroys its frontend, viewer/host teardown releases
both. Link popovers never enter the email document: the browser reads the script-free,
same-origin preview's hover/focus state from outside and draws a Vue popover; Electron
forwards Chromium's `update-target-url` and draws a third script-free view above the email
target. Client/inspector verification: [project.md](project.md).

## Link checks

`AuthorizedApplication` authorizes the message against one SQL snapshot and hands the
snapshot's markup and text bodies to a process-wide coordinator. The
coordinator keeps one queued or running check per message (later requests join it), bounds
queued checks, messages checked at once and outbound connections, and spawns the run on the
runtime. `sandpost-link-check` extracts and verifies links; the result replaces the message's
stored check in one storage transaction, ignoring an older run. Reads combine stored results
with the in-memory running state and never start a check. Runtime shutdown cancels runs. The
`[link_check]` configuration only decides whether non-public destinations may be requested.

## Personas

Message insertion schedules `pending` executions for enabled Personas whose address is an SMTP
envelope recipient, in the same SQL transaction as the message; SMTP never waits for a script.
`Application::run_personas` runs beside the listeners, outside transport supervision, and is
stopped by the same shutdown signal. It starts interrupted, then pending executions while fewer
than the configured number are active; each is an independent task that journals every step before
its effect, re-authorizes before `open`/`click` and after `wait`, and never retries an outbound
request. Restarts resume from the journal without repeating requests. Outbound requests reuse the
link checker's DNS-pinned public-address policy, redirects, TLS and timeouts through
`LinkChecker::visit`. Contracts and limits: [personas.md](personas.md).

## Outbound delivery

Message insertion queues a routing evaluation in the same SQL transaction as the message, only while
an enabled routing action uses an enabled SMTP Outbound; SMTP never waits for an external server.
`Application::run_outbound` runs beside the listeners, outside transport supervision, and stops with
the same shutdown signal. It evaluates queued messages against the most specific matching scopes
(explicit actions, no inheritance), creates one durable job per applicable action, and runs due
attempts as independent tasks bounded instance-wide and per outbound. Attempts reread configuration,
decrypt the password with the key file, deliver through `sandpost-smtp-outbound` and record
per-recipient outcomes with exponential-backoff retries. Jobs left `processing` by a stopped process
are retried after restart, accepting possible duplicates. Contracts: [outbound.md](outbound.md).

## MCP

`sandpost-mcp` is merged into the HTTP router beside `sandpost-web-api`, before the public-origin and
shutdown layers, so it also works when the frontend is proxied. Each request verifies a user-owned
access token, builds an `AuthorizedApplication` for its owner and runs one tool; there are no protocol
sessions. `wait_for_message` follows the same message events as SSE and stops when the client leaves,
the token is revoked or the server stops. Contracts and limits: [mcp.md](mcp.md).
