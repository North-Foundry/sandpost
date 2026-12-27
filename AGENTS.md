# Project instructions

This is the single project instruction entry point. Use `.agents/docs/` as the
source of conventions/contracts; read applicable documents before editing:

- `.agents/docs/project.md` — branding, application behavior, roles/mail access,
  SMTP/IMAP, configuration/API, frontend/Electron/website workflow, verification and limits.
- `.agents/docs/architecture.md` — components, crate boundaries, flows, deployment and limits.
- `.agents/docs/storage.md` — persistence contract, SQLite schema/migrations and
  migration-file conventions, async execution, transactions, user deletion,
  search outbox/index lifecycle and concurrency.
- `.agents/docs/backend-authoring.md` — implementing a storage backend against the contract.
- `.agents/docs/query-language.md` — syntax/types/collections, canonical verification,
  fingerprints, candidate limits and safety bounds.
- `.agents/docs/scope-engine.md` — memberships/mail-access composition, inherited
  filters, candidates, exact verification and durable synchronization.
- `.agents/docs/imap.md` — accounts/credentials, virtual mailbox and Web projections,
  placement/Trash, membership/UIDs/flags/user deletion, IDLE, configuration and limits.
- `.agents/docs/personas.md` — Persona ownership and global address uniqueness, scope
  authorization, envelope matching and durable scheduling, execution lifecycle and restart
  recovery, PersonaScript grammar/semantics, outbound HTTP security, configuration and interfaces.
- `.agents/docs/outbound.md` — SMTP Outbounds, scope relay/forward routing actions, routing
  scope resolution, durable delivery jobs, retries/restart and duplicates, credential encryption,
  recipient/destination safety, configuration and interfaces.
- `.agents/docs/mcp.md` — MCP endpoint, user-owned access tokens and permissions, tools and limits,
  waiting for mail, security, configuration and what is not implemented.
- `.agents/docs/logging.md` — log files, entry format, what is never logged, non-blocking writing,
  retention, crash detection and configuration.
- `.agents/docs/code-style.md` — TypeScript source policy for JavaScript-platform
  code, complete Rust/SQL naming and function/helper/test documentation rules.
- `.agents/docs/ui-patterns.md` — frontend interaction standard: dialog/detail view/sheet
  choice, tabs, save semantics, object action menus, creation entry points and conformance status.
- `.agents/docs/sandpost-palette.md` — colours, fonts and radii used before the shared UI library,
  kept to rebuild them as a library theme.
- `.agents/docs/imap-operation-matrix.md` — IMAP lifecycle audit, operation matrix and mode ownership decisions.
- `.agents/docs/imap-implementation-report.md` — completed specification review, implementation changes, test evidence and compatibility limits.
- `.agents/docs/commits.md` — commit format and workflow.
- `.agents/docs/versioning.md` — autonomous alpha/minor selection, first stable
  `1.0.0` criteria, shared versions, tags, artifacts, release workflow and website release data.

When changing `.agents/docs/`, check that this index's paths/descriptions match
all documents present; index only documents inside `.agents/`. Other changes do
not require an index review.

Apply these conventions rather than introducing competing ones. Query, scope
visibility and persistence changes must keep implementation, tests and the
corresponding documentation consistent. Distinguish implemented from planned behavior.

## Font sizes come from the theme

In the app and the site's documentation, never write a font size by hand (`text-[11px]`, `font-size: 13px`)
nor use Tailwind's own `text-xs` to `text-9xl`: use the steps of the shared library's scale, such as
`text-control`, and its `Typeset` for text to read. Exceptions should be none. The rules are in
`.agents/docs/ui-patterns.md` and in the library's own `docs/typography.md`. The home
page of the site has its own design and is not covered.

## Accessibility first

Accessibility comes before appearance, in every interface: the browser, the desktop app and the website.

- When the system asks for reduced motion (`prefers-reduced-motion: reduce`), do not play decorative
  motion: opening animations, particles, parallax, looping or large movements. Show the final state at
  once. This holds in every browser, Chrome included, and no setting of ours may override it.
- The shared UI library stops CSS animations and transitions in the frontend: do not repeat that
  rule there. The website does not use the library and checks it in its own CSS.
- Check JavaScript motion with `matchMedia` before starting an animation, and cover it with a test.
- Decorative motion never blocks the app: it can be skipped with a click or a key, is hidden from
  screen readers and never carries information that is not also available without it.
- Keep keyboard access, visible focus, accessible names and readable contrast in everything you add
  or change.

## Version selection skill

When completing product changes or preparing a release, use
`.agents/skills/sandpost-versioning/SKILL.md` to evaluate the accumulated release
scope and choose or reuse the appropriate version without asking the user to
choose the increment. Documentation/test-only work does not require a bump.
This skill follows `.agents/docs/versioning.md`; it does not authorize publishing.
