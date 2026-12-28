# Sandpost

Sandpost is a self-hosted development email catcher with a shared Vue mail
interface, Rust application/runtime, SMTP ingestion, authenticated HTTP API,
and an optional Electron desktop shell with a Rust Node-API addon. It includes
canonical user accounts with global roles (Owner, Member, Viewer) and a per-user
mail access, one global SMTP server with centrally administered SMTP access credentials,
hierarchical scopes, personal/shared saved Views, and one IMAP service through which every user can
connect mail clients with personal IMAP accounts. Mail access and scope assignments authorize
messages; Views organize mail and do not grant access. All captured mail forms one pool. Primary organization and deletion belong to each Sandpost user and are shared by Mirror
IMAP accounts. Independent accounts retain their own folders, flags, Trash and history,
bounded by current owner permissions. Physical message content remains shared until all
retaining views release it. Every authenticated user can check a message's HTTP(S)
links from the server; results are stored once per message and shared by everyone who can read it.
Owners and Members can share a message with a public link that anyone can open without an account;
the link outlives the deletion of the message, but not its owner's access to it. The desktop app has no links.
Owners and Members can create Personas: virtual recipients with installation-unique addresses
whose PersonaScript waits, opens (loading remote images), branches on query conditions and clicks
links on readable mail addressed to them, from the server and bounded by their owner's access.
Captured mail never leaves the sandbox unless an Owner configures external delivery: reusable SMTP
Outbound connections plus scope routing actions that relay mail to its original envelope recipients
or forward copies to chosen recipients, delivered durably in the background ([outbound.md](outbound.md)).

## Product branding

The product name is **Sandpost**, one word with only the initial **S** capitalized. Use it in user-facing text, documentation, window titles, and distribution names. Technical names retain their required spelling: `sandpost` crates/packages, `sandpost://` URLs, `SANDPOST_*` variables, and existing paths such as `SandPost.app`.

Logo and icon artwork lives in `assets/brand`. electron-builder takes the macOS icon from the layered `Sandpost.icon` (Icon Composer), which requires Xcode 26 or later on the packaging machine, and the Windows/Linux icon from `sandpost-icon-1024.png`. Windows and Linux packages also carry `sandpost-icon-48.png` or `sandpost-dock-512.png` as `icon.png`, which the About panel reads. The browser tab icon is `apps/frontend/src/assets/sandpost-favicon.svg`, a copy of `sandpost-favicon.svg` kept in the frontend because the container build receives only `apps/`; update both together. For the same reason the icon of browser notifications, `apps/frontend/src/assets/sandpost-notification.png`, is an 8-bit copy of `sandpost-icon-1024.png`, in full size because macOS enlarges it in an expanded notification.

All of this artwork is generated and committed: `yarn workspace @sandpost/desktop draw:artwork` draws every file again through Electron. `apps/desktop/icon/artwork.ts` holds the envelope, the grains, the dune and their colors, and `apps/desktop/icon/logo.ts` the logo made from them, still (`sandpost-logo.svg`, used by the landing page and the Windows installer) and animated (`apps/frontend/src/assets/sandpost-mark.svg`), and the smaller drawing of the browser tab icon. Edit the sources and run that command, never the files. It writes the drawings and the installer images on every system; `sandpost-icon-1024.png` and what is made from it (the 48-pixel, Dock and notification icons and `Sandpost.icns`) need Icon Composer, from Xcode 26 or later on a Mac, and elsewhere the command ends with an error that says so. The opening animation keeps its own copy of the envelope in `apps/frontend/src/features/splash/envelope.ts`; tests compare it and the committed drawings with the sources. The sand that falls from the worn corner follows the same plan in the animated logo and in the opening animation (`features/splash/crumble.ts`); when the mark scatters, its pixels break up into plain squares, a little wider in flight than in the mark, which wear down as they fly and disappear before they look like dust. It plays only in the first window after the desktop app starts, which main marks with `--sandpost-first-window`: a window closed and opened again from the macOS Dock goes straight to the app, on the background of the current appearance. That first window opens on the blue the animation starts from (`features/splash/cover.ts`), and the preload covers the page with the same blue until `liftCover` in `main.ts`, so neither the unthemed page nor the app shows before the animation. The animation's canvas keeps that blue behind it until the gold is about to uncover the app.

The installer artwork in `assets/brand/installer` is a light Sandpost mail screen whose selected message crumbles into the logo's sand. `apps/desktop/installer/artwork.ts` draws it as SVG, together with the Finder window's size and icon positions, and `draw:artwork` renders it. It contains no text, so it needs no translation, and stays light because Finder may draw icon names in black.

## Build and run

Requirements: Rust 1.100+, Cargo, a C compiler (bundled SQLite), Node.js 24 LTS, and Yarn 4. Use `nvm use` to select the version declared in `.nvmrc`. Install JavaScript dependencies at the repository root; Rust crates share the root workspace and lockfile.

```sh
yarn install
cargo build --workspace --locked
cargo run -p sandpost --locked
```

Defaults are HTTP `127.0.0.1:8025`, SMTP `127.0.0.1:1025`, and IMAP `127.0.0.1:1143`. `sandpost-web-api` embeds `apps/frontend/dist` at compile time when it exists, so a build after `yarn workspace @sandpost/frontend build` serves the web interface from the single binary and a frontend change recompiles it. Without a configured frontend proxy, HTTP serves embedded assets when present and otherwise only the API. The runtime serves embedded assets and uses `index.html` for non-API SPA paths; unknown `/api` paths remain 404. Node is a build dependency only; the runtime needs no external frontend directory.

Every workspace uses the same version of a shared dependency. After changing one, run `yarn syncpack:list` to find differences, or `yarn syncpack:fix` and `yarn install` to align them to the highest. TypeScript stays on 6 everywhere because `vue-tsc` does not start with 7.

`yarn run sandpost-cli:build` builds the CLI and its frontend prerequisite. `yarn run sandpost-cli:dev` asks Turbo to run the ordinary `dev` task concurrently for Sandpost and its dependency graph. Each package has only one `dev` task. The shared `@sandpost/vite-plugin-hot-file` workspace in `packages/vite-plugin-hot-file` exports `hotFile()` directly from TypeScript source, which any Vite configuration can include. Node.js 24 runs the plugin tests directly from TypeScript; `check` performs separate type checking. It finds the workspace root and atomically writes the actual HTTP origin as plain text to `.vite-hot-file` there once listening, removing its publication on normal shutdown. The frontend configuration uses this plugin for browser, mock and current desktop starts; future Vite configurations can import the same package. The file is ignored by Git and shared by frontend dev servers; the latest publication wins. The crate's `dev` command runs Cargo with `--frontend-proxy-file ../../.vite-hot-file`. Rust reads that file directly, waiting up to 30 seconds for publication. No process output is parsed. The CLI listens at `http://127.0.0.1:8025` and proxies non-API HTTP requests and WebSockets to that Vite server, providing the UI and HMR at the CLI URL; the announced Vite URL remains available for opening the frontend directly. Stopping the command stops both frontend and backend; Turbo cancels the other task if one fails. The proxy URL is reported as `Frontend proxy` even when no embedded `dist` exists. The proxy can be configured in debug and release builds; if its upstream is unavailable, proxied requests return 502. The Rust CLI binary is built for the host platform at `target/release/sandpost` (Windows: `sandpost.exe`). Use `yarn workspace @sandpost/frontend dev:mock` for Vite with the explicit mock client, `yarn workspace @sandpost/frontend build` to type-check and build, and `yarn workspace @sandpost/frontend test` for frontend tests. `yarn workspace @sandpost/desktop dev` builds the native addon and Electron main/preload, runs Vite on 1420, and launches Electron; browser Vite uses 5173. The desktop workspace's `native:build`, `check`, `test`, `smoke`, `smoke:preview`, `build:dir`, and `build` scripts cover addon, IPC, Electron and packaging tasks. Run `node scripts/native-smoke.cjs` for native runtime smoke coverage after building the addon. Pass `--dev` to desktop smoke for the development app. Electron ships Vue assets and native artifacts outside ASAR; packaged users need no toolchain. The CLI build workflow builds macOS ARM64/x64 and Ubuntu 26.04 GNU x86_64 binaries. Windows x86_64 builds are temporarily disabled while real-process frontend proxy startup tests are repaired. Ubuntu 26.04 is the Linux build and smoke-test baseline, pinned with the `ubuntu-26.04` runner label. GNU binaries may require the build image's glibc version, so compatibility with older Ubuntu versions, Alpine and other Linux distributions is not promised. macOS builds are unsigned and not notarized. Until release CI has run successfully, only macOS ARM64 has local native/release build verification; the other targets are configured, not validated.

From any workspace, run `yarn run sandpost-cli:dev` and open `http://127.0.0.1:8025` to use the live frontend. To run the backend separately against an existing Vite server, use `cargo run --locked -p sandpost -- --frontend-proxy-url http://127.0.0.1:5173`. The crate-local `yarn run dev` starts only Rust and reads the file from an already running frontend. The `--frontend-proxy-file PATH` option exists only when Rust debug assertions are enabled; it is rejected and its reader is not compiled in release builds. `--frontend-proxy-url URL` exists in every profile and takes precedence when both flags are supplied, so the file is neither read nor awaited. Without the explicit URL, the debug file value overrides TOML. Neither profile discovers a proxy file implicitly; the crate script supplies its path. The optional TOML setting `[frontend] proxy_url = "http://frontend:8080"` configures the same proxy; the CLI flag overrides it. The URL must be an HTTP or HTTPS origin with a DNS name or IP address and root path only, without credentials, query, or fragment. With a proxy configured, `/api` requests stay on Rust and other HTTP requests and WebSockets go to the upstream. Without a proxy setting, embedded assets are served when available; otherwise HTTP serves only the API. WebSocket tunnels close when the runtime shuts down.

The mock has 24 synthetic messages and supports inbox creation, search, deletion, decoded attachments, raw MIME, keyset pages, and ready events. Its mutations last only for the client lifetime and do not exercise Rust. Normal Vite/build uses HTTP; Electron's explicit `window.sandpost` preload API takes precedence over mock configuration. Browser bundles contain no Electron imports or native shims.

Send a test message with Python's standard library (the CLI prints the session-protected list endpoint after startup):

```sh
python3 - <<'PYMAIL'
import smtplib
from email.message import EmailMessage
m = EmailMessage()
m['From'] = 'dev@sender.test'
m['To'] = 'developer@recipient.test'
m['Subject'] = 'Hello Sandpost'
m.set_content('Captured locally.')
with smtplib.SMTP('127.0.0.1', 1025) as smtp:
    smtp.send_message(m)
PYMAIL
```

The CLI stores data in `$HOME/.sandpost` by default: SQLite is `sandpost.sqlite3`, derived search state is under `search`, and installation metadata is `instance.json` (metadata does not determine setup state). Facts/attachment metadata use relational rows; original MIME, including attachment bytes, stays in SQLite. SMTP commits before acknowledging mail. SIGINT/SIGTERM stop listeners with bounded draining; embedded runtimes expose shutdown and drain on host exit.

After storage/listener initialization, stdout prints a plain-text connection summary; tracing goes to stderr, colors require a TTY and no `NO_COLOR`. It reports the Web UI URL when the frontend is embedded, the `Frontend proxy` URL when configured, actual API/bind addresses, SMTP host/port and encryption/AUTH state, SQLite path, the configuration file when one was read, and IMAP connection/security or disabled status. Wildcard binds map client instructions to the matching loopback family while `Listening` shows the actual bind; port 0 reports the allocated port. In the CLI a bind failure of any listener stops startup. The SMTP listener is configured only through environment variables, TOML, and defaults; its address, status, and security settings are read-only in the interface and require a restart to change.

When no Owner exists, each startup prints a fresh 256-bit setup key and local `/setup` URL. `GET /api/v1/instance` reports `{ initialized, setupKeyRequired }`; the browser verifies the key at `POST /api/v1/setup/authorize`, then submits Owner fields with the temporary authorization in `setupKey` to `POST /api/v1/setup`. Authorizations expire in 10 minutes, at most 64 are kept (oldest evicted), and restart or successful setup invalidates them. That field also accepts the setup key itself, and its former name `bootstrapSecret`. Setup creates no session; login follows. The key is never exposed by HTTP or persisted in frontend storage. Setup remains available whenever storage has no Owner, even if non-Owner accounts or `instance.json` exist; Owner creation is atomic, preserves those accounts, and honors unique email. Metadata is written after Owner creation; a metadata-write failure locks setup for that process, while restart recognizes the committed Owner.

Setup validation/server errors appear inline. If another client initializes the instance, setup exits to login or the authenticated app; refresh rereads status without persisting the key or authorization.

Electron is trusted: native status says no setup key is required, and `NativeRuntime::setup` injects the setup key through origin-checked IPC; the renderer supplies only Owner fields. The mock uses `sandpost-test-secret`, the same authorization flow, and a 12-byte minimum password.

### Container image

The root `Dockerfile` builds the Vue frontend with Node.js 24 and the Rust CLI
with the musl target, then copies the static executable into `scratch`. Node,
Rust, package managers and a shell are not included in the runtime image. The
runtime includes a CA trust bundle for HTTPS frontend proxy connections and runs
as UID/GID `65532:65532`. The image defaults to HTTP/SMTP/IMAP on `0.0.0.0` and stores
data in `/data`. SMTP retains its ordinary AUTH policy, requiring credentials on the
wildcard bind. Without a certificate SMTP and IMAP work in clear text and warn in the logs.

Build from the repository root:

```sh
docker build -t sandpost:local .
```

The `verification` build target compiles the existing smoke runner and checks the
musl executable, embedded frontend, SMTP/HTTP/IMAP, indexing and restart behavior
inside the builder. The runner and its dependencies do not enter the runtime image:

```sh
docker build --target verification .
```

Mount all of `/data` persistently, including the derived `search/` directory.
Keeping only SQLite forces an index rebuild before listeners open on the next
startup. The image prepares `/data` for its runtime user; Docker named volumes
inherit this ownership when initially populated. Host bind mounts must already
be writable by UID/GID `65532:65532`. The runtime supports a read-only root
filesystem with `/data` writable.

Run the local image, or replace `sandpost:local` with a published version:

```sh
docker run --name sandpost --rm \
  -p 127.0.0.1:8025:8025 -p 127.0.0.1:1025:1025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --read-only sandpost:local
```

Read the key using `docker logs sandpost`. The volume preserves SQLite, the search index and `instance.json`. Mounting a TOML file and pointing `SANDPOST_CONFIG` at it configures the process from that file; environment values override TOML. A non-loopback SMTP bind requires AUTH by default; create an SMTP access or explicitly set `SANDPOST_SMTP_AUTH=optional`. IMAP listens on port 1143 of the container and needs only a published port, `-p 127.0.0.1:1143:1143`. With a certificate (`SANDPOST_IMAP_TLS_CERTIFICATE`/`_PRIVATE_KEY`, or the SMTP pair) it uses TLS; without one it starts in clear text and logs a warning. `SANDPOST_IMAP_ENABLED=false` turns it off. Image publication is configured in [versioning.md](versioning.md#container-publication).

`sandpost-test-runner mail-burst` sends synthetic traffic to an already running SMTP server, defaulting to `127.0.0.1:1025`. It shares the runner package with `smoke-test`, which starts its own isolated server. Run through Cargo as follows:

```sh
# Send 50,000 messages consecutively, then exit.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 50k

# Send four groups, with ten seconds between them; one cycle by default.
cargo run --locked -p sandpost-test-runner -- mail-burst tiny --pattern '50,10,1,50' --interval 10s

# Custom pauses and a freshly sampled inclusive random count, repeated twenty times.
cargo run --locked -p sandpost-test-runner -- mail-burst tiny --pattern '50,10s,10,1s,rand(10,100)' --cycles 20

# Send one rich HTML message to a chosen recipient.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 1 --format html --to developer@example.test
```

`full` requires a positive `--count` and has no artificial pauses. `tiny` requires `--pattern`; counts are positive integers with optional decimal `k`/`K` suffixes, and `rand(min,max)` samples a new inclusive integer each time that group runs. An explicit pause after a quantity overrides `--interval` for that boundary. Durations are nonnegative integers with `ms`, `s`, or `m` units. The default interval is one second; it also separates the final group of one cycle from the first group of the next. No pause follows the final finite group, including an explicitly written trailing pause. `--cycles` defaults to one; zero repeats until Ctrl+C. Quote patterns so the shell does not interpret parentheses. Malformed patterns, incompatible options and finite count overflows fail before sending.

Every message uses `mail-burst@sandpost.test` as its sender. Both modes accept `--to ADDRESS` for one recipient, defaulting to `developer@sandpost.test`; the address is used for both the SMTP envelope recipient and the `To` header. Both modes accept `--format txt|html|newsletter` (default: `txt`). HTML and newsletter messages use `multipart/alternative` with matching HTML and plain-text bodies. HTML uses a responsive delivery-report template containing inline styles, light/dark media queries, columns, a summary table and a call-to-action link. The newsletter is branded Sandpost Weekly and includes an unsubscribe link tied to the message ID. These templates are self-contained and make no external asset requests. Both modes also accept `--host`, `--port`, `--username`, and `--password-env`. AUTH LOGIN reads its password from `SANDPOST_SMTP_PASSWORD` by default, keeping it out of command arguments and logs. One SMTP connection is reused within each group and closed before pauses; the generator neither adds TLS nor automatically retries a failed message. Messages have unique IDs and dates; standard burst messages also include cycle/group/message metadata. Only final successful SMTP DATA replies count as accepted; a lost reply can leave delivery unconfirmed and is never retried. Terminal output reports cycle/group progress, accepted counts, elapsed time, average throughput and pauses. Ctrl+C stops between operations or interrupts a pause promptly, prints the confirmed totals and exits 130; an in-flight network operation is bounded by its five-second socket timeout. SMTP failures print partial totals and exit unsuccessfully.

`--to ADDRESS` must be a single ASCII dot-atom mailbox, without a display name or whitespace; the supplied casing is preserved in the SMTP envelope and `To` header.

Mail bodies live in `crates/sandpost-test-runner/templates/`: `plain.txt` is the default TXT body; `newsletter.html` and `newsletter.txt` provide the HTML newsletter and matching text alternative selected with `--format newsletter`; `delivery-report.html` and `delivery-report.txt` provide the HTML message and text alternative selected with `--format html`. Newsletter and HTML templates use `{{identifier}}` for message-specific links; delivery-report templates also use `{{cycle}}`, `{{group}}` and `{{number}}`. Templates are embedded in the executable at build time; rebuild the runner after editing them.

### Website

`apps/website` (`@sandpost/website`) is the public website: the home page and, under `/docs/`, the user
documentation, built with VitePress 2 (exact alpha version pinned in its manifest). It is isolated from the runtime: no crate,
frontend or desktop code imports it, the Dockerfile does not build it and release archives do not contain it.

- **Folders**: `.vitepress` holds only what VitePress looks for there, `config.mts` and the entry point
  `theme/index.ts`. Pages and public files are in `pages`; components, data, assets, scenes, envelopes and the page's
  stylesheet are in `src`.
- **Documentation**: Markdown in `pages/docs`, drawn by North Foundry's shared VitePress theme in the application's look, without the
  `bold` accent. `src/data/menu.ts` lists every page once, which a test checks. `%VERSION%` in a page becomes
  the release that the home page offers, and ` ```mermaid Caption ` a diagram. The pages describe that release: update them with the
  behaviour they describe. The theme also brings the search, whose index is a file of the site.
- **Header**: `src/components/SiteHeader.vue` is the one bar of the whole site. The home page shows it `floating`; `.vitepress/theme/index.ts`
  puts it over the documentation through the theme's `layout-top` slot, and `SiteFooter.vue` under it through `layout-bottom`; the theme knows nothing of them. The home page keeps logo
  and links in line with its content, the documentation at the two ends of the window. On a phone the bar keeps only the logo: `SiteMenu.vue` opens the links on the
  home page, and the theme's menu has them in the documentation (`links` in the configuration). The current link (`aria-current`) is lit: Docs in the documentation, Features while its section is read. Between
  the two both slide to their places and the height, `--header-height` in `site.css`, moves to the new page's, except under reduced motion.
- **Look**: the documentation follows the light or dark scheme of the reader's system, as the application does by default, and
  has no switch. The home page is always light, inside its own `light` element. It has web-ui's Sandpost theme in its `bold` accent and light scheme, with the library's components: buttons,
  cards, separator and the North Foundry mark. The accent is reserved for this site and never used in the application:
  it keeps Sandpost's fonts and proportions and enlarges text and controls by one factor; only the
  page's large titles have sizes of their own, also set there. `src/styles/site.css` only
  lays out the page, and text takes the steps of the library's scale without sizes or line heights of its own. A
  missing look goes into the accent, not here. To try a library change before it is
  published, set `SANDPOST_UI_LIBRARY` in `apps/website/.env.local` to the folder of a `web-ui` checkout, which then serves development and builds.
- **Page**: `pages/index.md` renders `src/components/LandingPage.vue`, which brings its own header and footer. Its data
  is in `src/data`; keep it true to implemented behavior.
- **Scenes**: the two large pictures (`conveyor`, `receiver`) are signed distance fields drawn in WebGL 2 by
  `src/scenes`, dithered into the colors of the logo. They redraw only while visible and stand still under
  reduced motion. Without WebGL 2 or JavaScript the page shows the stills in `pages/public/scenes`: replace them when a
  scene changes.
- **Features**: `src/data/features.ts` lists three shelves of four features, each with a picture from
  `src/envelopes/envelopeScenes.ts`: an envelope that acts the feature out on a 56×40 grid of a 2D canvas. A
  picture plays once when it comes on screen and again when it is pointed at or tapped. The envelopes use the blues of
  the app's icon in faces lit from the left, with a little low-contrast dithering and no sand. Under reduced motion a
  picture shows its closing pose, which must therefore explain the feature alone.
  The cabinet (`furniture` in `site.css`) carries the names of the shelves on its beams. Its grain is the
  `cabinet` scene: the same drifting dust on the same blue as the sky of `conveyor`, a little darker to show on narrow beams, still under reduced motion; without WebGL 2 the cabinet is plain.
- **Product tour**: plays a recording of the real application with sample data, `tour-wide.mp4` and `tour-narrow.mp4`
  in `src/assets`. The chapter times in `src/data/tour.ts` belong to those recordings and change with them.
  It plays only on screen, can be paused, and under reduced motion shows one still moment per chapter.
- **Overscroll**: pulling the page past its ends shows the root's background, cobalt above and gold below.
  `src/overscroll` names the nearer end in `data-overscroll`, changing halfway down where the page covers it, and
  `site.css` picks the theme colour.
- **Leaving the page**: VitePress changes page without reloading, so scenes, pictures, tour and header each take an
  `AbortSignal` and stop when the reader leaves.
- **Downloads**: `src/data/release.data.ts` asks GitHub for the releases while the site is built, so visitors never contact
  GitHub. The page offers the newest stable release or, until there is one, the newest pre-release, which GitHub's
  "latest" address skips; version, stage, buttons and container command follow it. A build without an answer or with a
  missing file fails, and Turborepo never caches it. Build again after publishing a release; nothing is edited.
- **Search engines and language models**: `config.mts` gives each page its canonical address, preview tags and
  schema.org data (`src/data/structuredData.ts`). `buildEnd` writes `robots.txt` and, through `src/llms`, `llms.txt`,
  `llms-full.txt` and a Markdown version of each page, such as `/docs/quick-start.md`. They follow the menu and the
  pages, so nothing is edited by hand; the development server does not serve them. `_headers` keeps them out of
  search results. Cloudflare can add its own rules before `robots.txt`; they are set in its dashboard.

Use `yarn run website:dev`, `yarn run website:build` (output in `apps/website/dist`) and `yarn run website:preview`.
Canonical links and the sitemap use <https://sandpost.northfoundry.eu>; `WEBSITE_URL` and `WEBSITE_BASE` change the
origin and the path. The `Website` workflow type-checks, tests, builds and link-checks it.

Nothing publishes it automatically: after a release, build it and run `yarn dlx wrangler@4 deploy` in `apps/website`,
signed in to the North Foundry account with `wrangler login`. `wrangler.jsonc` sends `dist` to the Cloudflare Worker
`sandpost-landing`, named after the page it replaced, which keeps the earlier versions to go back to.

### Marketing images

`apps/marketing` (`@sandpost/marketing`) holds the scripts that draw the promotional images. It is a private tool: it
is never built, published or imported by another workspace. Each file in `images/` is one image and draws it when run,
for example `node apps/marketing/images/1-hero.ts`; `yarn run marketing:images` draws all of them, and
`yarn run marketing:images 5- 6-` only those whose name starts that way. The PNGs go to `apps/marketing/output`, which
Git ignores: keep the scripts, not the images.

- **Style**: `src/design.ts` holds the size, colors, fonts and pieces of a card (`title`, `paragraph`, `framedScreen`,
  `letterSheet`, `flatSand`, `mailboxScene`). For a new image copy the closest script, change its text and reuse these
  pieces, so that all images stay in one style. The fonts are those of the Sandpost theme, imported from the shared
  UI library: do not add another font package.
- **Screens**: `src/studio.ts` captures the real application, in any theme, with the installed Google Chrome. It starts
  the latest build in `target` (or `SANDPOST_BINARY`) on free ports with temporary data, which it deletes at the end;
  a running Sandpost is not touched. Build first, so that the pictures show the current interface.
- **Spam**: `5-spam.ts` shows the real verdict of SpamAssassin, which the temporary Sandpost installs from its
  compiled catalog, downloading about 8 MB each time. `SANDPOST_SPAM_CHECK_CATALOG` names a local catalog instead,
  such as `dist/catalog.json` of `sandpost-spam-engine`. The user's own rules are never read.
- **GitHub previews**: `github-sandpost.ts` and `github-spam-engine.ts` draw the social previews of the two repositories,
  2400 × 1200 pixels. GitHub has no API for them: upload each one in the repository's **Settings → General → Social preview**.
- **Sample data**: `src/sampleData.ts` holds every message, user, scope and Persona on screen. Keep them invented.
- **Tour**: `yarn workspace @sandpost/marketing tour` records the product tour of the site, in its wide and phone cuts,
  with one chapter each for Inspect, Personas, Spam, Users, MCP and Themes. `videos/tour.ts` holds what happens on
  screen and `src/recorder.ts` records and encodes it; it needs macOS with its command line tools. `output/tour` then
  holds the videos, one picture per chapter and the chapter times. Copy both videos to `apps/website/src/assets`,
  make the posters there from the `inspect` pictures and write the times in `apps/website/src/data/tour.ts`.
- **Drafts**: `drafts/` is ignored by Git and holds texts set aside, such as the X thread for 1.0. Leave it alone
  unless asked.

### Occupied ports

The desktop app opens even when the address of SMTP, IMAP or HTTP cannot be bound, for example because Sandpost already runs in Docker. `SandpostRuntime::start_with_available_listeners` starts without those services and tries each address again every two seconds; the service starts by itself once the address is free. `Application::listener_problems` lists the waiting services, and each change reaches the interface as a resync. Owners see all of them, other users only IMAP. The interface marks SMTP or IMAP in the sidebar and explains the problem on that page; HTTP is explained on the SMTP Inbound page. Sandpost never moves to another port by itself, because clients would keep sending to the configured one. Every other startup failure, such as an unusable certificate or database, still ends with an error dialog.

### Running in the background

On macOS the Rust runtime lives in a server process of its own (`apps/desktop/src/server`): the app's executable started with `ELECTRON_RUN_AS_NODE`, which loads the native addon and has no window. Main uses it through `connectServer` (`src/main/server-connection.ts`), which offers the same interface as the addon, so IPC does not know the difference. They talk over a Unix socket that only the user can open, `server.sock` in the user data folder, or in the user's temporary folder when that path is too long.

Quitting the packaged app, with `⌘Q` or in any other way, leaves the server running: SMTP, IMAP, HTTP, Personas and outbound deliveries go on, and the next start finds it. macOS itself shows the dot and "Running in Background" in the Dock, because a process started by the app outlives it; its "Stop Running in Background" stops the server with SIGTERM, handled as a normal shutdown. "Quit and Stop Server" (`⌥⌘Q`) in the app menu stops it from the app. The setting "Keep running in the background" turns this off; it is saved with the other choices of the main process in `desktop.json` in the user data folder, and is on from the start.

The setting "Start Sandpost at login" has three choices: no, in the background, or with the window. The last two write a launch agent, `~/Library/LaunchAgents/eu.northfoundry.sandpost.login.plist`, that opens the app with `--opened-at-login`; Electron's login items are not used because macOS refuses them to an app without an Apple developer signature. The file is the choice: if the user turns the item off in System Settings, Sandpost still shows it as chosen. At each start the app corrects the agent when the copy it opens no longer exists. How it opens is saved as `windowAtLogin` in `desktop.json`. In the background, the app opened at login starts the server and quits without a window. That needs a server that goes on after the app, so while "Keep running in the background" is off the choice is unavailable and Sandpost opens with its window.

At its first start the packaged macOS app opens a welcome dialog (`features/welcome`), after the opening animation and over whatever page is behind: a greeting, then one question about quitting and one about login, with the current choices selected. The answers are saved together at the end and set `welcomed` in `desktop.json`; closing the dialog earlier changes nothing and it returns at the next start. It appears only where the app can run in the background, so never in browsers, during development or on Windows and Linux.

- The server ends with the app unless told to go on, so a crash of an app that did not ask for it leaves nothing behind. A failure of the server closes the app with an error, as before.
- A server of another build (version, commit, addon) is stopped and replaced when the app starts.
- Leaving a running server signs out a session that is not remembered. Remembered ones are restored from the app's cookie.
- With the app quit there are no notifications: the interface creates them.
- `yarn dev` and the smoke tests use the same server process but always stop it. Only one server uses a user data folder, so starting the development app replaces a packaged one left running.
- Windows and Linux load the addon in the main process, and quitting stops everything: they have no equivalent of the Dock's indicator, and an invisible server would surprise the user.

### Security and native preview

Electron enables renderer context isolation/sandboxing and disables Node integration. IPC validates the owned window, main frame and trusted origin; preload exposes no filesystem or shell access. The renderer is granted only two Chromium permissions, clipboard writes and notifications.

The native menu is built in `apps/desktop/src/main/menu.ts`, with its texts for the six languages in `menu-labels.ts`: app menu (macOS), File with New, Edit, Go, Message, Window (macOS) and Help; on Windows/Linux Settings and Quit are in File and About is in Help. A View menu with Reload and Developer Tools appears only in unpackaged runs. Reload has no shortcut, so `CmdOrCtrl+R` does nothing in the app. Zoom and full screen have no menu item and no shortcut: the size of the interface is in the settings (see [ui-patterns.md](ui-patterns.md)). The interface decides what is available: components declare handlers with `useMenuCommands` (`apps/frontend/src/runtime/menuCommands.ts`) under the same conditions as their buttons, and `sandpost:menu:update` reports the language and the commands on offer; main accepts only known commands and sends the chosen one back on `sandpost:menu:command`. Every modal calls `useMenuModal`, which withholds all commands while it is open (`BusyDialog` already does). With the macOS window closed, Settings, Search, New and Go stay available: they reopen it and run once offered. Moving to Trash has no menu shortcut, because the list has its own and the same keys edit text. Help opens only the fixed GitHub pages listed in `menu.ts`; the interface cannot supply an address. "Copy Diagnostic Information" copies the app, Electron, Chromium and system versions only. The About panel is the native one: version, commit (macOS, written in by Vite), description, copyright and license.

HTTP has no built-in TLS. Without SMTP/IMAP certificates, credentials and HTTP sessions are clear text; keep listeners on loopback or protect them with a trusted boundary/TLS-terminating proxy. A proxy also needs `http.public_url`. SMTP AUTH defaults to optional on loopback and required elsewhere; TLS `auto` requires STARTTLS on non-loopback when a certificate exists. IMAP without a certificate works in clear text on every address and logs a warning on non-loopback ones. See Configuration and [imap.md](imap.md) for exact protocol and mailbox behavior.

Browser HTML preview uses an iframe sandboxed with only `allow-same-origin` (never `allow-scripts`) and a restrictive content policy. Same origin lets the trusted application read the preview's `:hover`/focus state and link geometry from outside to describe checked links; the email itself still runs no script, loads no remote resource, submits no form and cannot navigate the application, and nothing is injected into its document except the root's `overflow-y`, set while the frame is as tall as the email, and two listeners of the application: one cancels clicks on links, the other hands the keys to the page for its shortcuts. For the inspector, Electron uses a dedicated `WebContentsView` with no preload, Node access, application session, or persistent storage; a private session serves only the current document through `sandpost-email:`. Response CSP includes an empty `sandbox`; scripts, remote/application resources, nested frames, connections, permissions, downloads, popups, and navigation are blocked, while inline CSS and data images work. The same wrapped document is used in both previews; no separate HTML sanitizer is claimed. Electron reports the link under the pointer or keyboard focus through Chromium's `update-target-url` event (the status-bubble signal), so this needs no script in the native email document; the renderer answers with plain text that main draws in a separate script-free, transparent `WebContentsView` popover beside the pointer (or at the preview's lower edge for keyboard focus), inside the preview and hidden on any layout change, message change or overlay.

Attached images that the email shows with `cid:` URLs (RFC 2392) are put inside the preview document as `data:` URLs, the only images its policy allows, so they work the same in the iframe, in the desktop inspector and on the public page of a link, and the policy does not change. The message detail gives the attachment index of each `Content-ID` (`inline_attachments`); `embeddedImages.ts` reads each attachment it needs once, through the ordinary attachment call, and replaces the references in a document parsed with `DOMParser`, which loads and runs nothing: `src` of `img` and `input`, `background`, SVG `image`, and `url()` in style sheets and `style` attributes, found with the Lezer CSS parser. `srcset` is not covered. Only attachments declared as images, or as `application/octet-stream`, are embedded. Until they are read the preview stays empty, so broken images never flash; an image that is missing or cannot be read, or that would take the document over 15 MiB, stays as written and shows as broken. The stored HTML, the `.eml` and the HTML check keep the original references.

In the HTML view, in the browser and in the desktop app, the email is shown by the iframe, as tall as the whole email: the message panel scrolls, the email does not, and a short email fills the height that is left. The application measures the email from outside once it has loaded and when its content or width changes. An email wider than the panel scrolls sideways in its frame, and one sized on the frame itself (`100vh` plus other content) keeps its own vertical scrolling, because it would outgrow any height. Links do not open: the application cancels their clicks, or a blocked page would replace the email; links to a place in the email itself (`#section`) work.

The desktop-only Inspect button, at the right end of the message's tabs, switches to the HTML view and shows the email in its native view, still whole and scrolling with the panel, and opens its inspector, either in a separate window or docked below the message. The button beside it, disabled while the inspector is closed, moves it between the two without restarting DevTools; the choice and the height of the docked inspector, resized with the line above it, which closes it when dragged to the bottom, are remembered on the device (`useInspectorPlacement.ts`), and the first time it opens in a window. Pressing Inspect again closes a docked inspector, and brings one in a window to the front, also when it is minimized. The room for a docked inspector slides open and closed, at once with reduced motion, and the native view appears when it stands still. Closing the inspector leaves the HTML view; choosing another tab, leaving the message view or closing the app window closes the inspector. The native view is used only here, because it is drawn above the page: macOS does not clip a native view to its parent, so it covers only the part of the email in sight and shows that part by scrolling its document to where the panel is. The wheel, scrolling keys and any other movement inside it (a `#section` link, DevTools revealing an element) are passed to the panel over `sandpost:preview:scroll`. The code for this (`apps/desktop/src/main/email-scroll.ts`) runs in an isolated world of the email's document, which itself still runs no script, and a user style hides its scrollbar. An email sized on its viewport (`100vh`) can be laid out differently here than in the iframe, because this viewport is only the part in sight. The inspector is a fresh DevTools frontend in a `WebContentsView`, attached to the email target, never to the app renderer, and without preload: it is a child of a `BaseWindow` of its own or, docked, of the app window, over the room that the page keeps for it. Its window opens where it was last closed, until the app window closes. The email target survives message changes; generation checks discard stale loads. DevTools follow the resolved light/dark theme, including system appearance, and the inspector stays hidden until it is applied. Chromium creates each DevTools setting only when something first uses it, so a setting of one panel, such as `sidebar-position`, may not exist: only `ui-theme`, used at startup, is changed.

Vue sends the visible part of the email's rectangle, and how much of the email is scrolled out above it, over `sandpost:preview:*` IPC, validating the owned application main frame and payloads; main converts them using renderer zoom and updates native bounds on scroll/resize/layout. While the window is resized the native email stays in sight, at its last bounds until the next ones arrive: hiding it at every step would flash. It hides while the message list is resized or a message is dragged, overlays are open or still closing, or its region is out of sight or cut at a side; the iframe remains the fallback. Failures fall back to browser preview. A docked inspector hides and returns with the native email in all these cases, except that it stays in sight while the email is scrolled away. The native email and the inspector are destroyed on unmount or host navigation/crash/close. In pinned Electron 44.5.1, the caller-owned DevTools frontend survives `closeDevTools()`/`close()`, so cleanup calls the native `destroy()` binding (missing from TS declarations); smoke coverage checks cleanup/reopen. Recheck Chromium settings and this binding on Electron upgrades.

## Configuration

| Environment variable | Default | Meaning |
| --- | --- | --- |
| `SANDPOST_CONFIG` | `~/.sandpost/config.toml` | Configuration file read at startup; an explicitly named file must exist |
| `SANDPOST_HTTP_BIND_ADDRESS` | `127.0.0.1` | HTTP interface address |
| `SANDPOST_HTTP_PORT` | `8025` | HTTP port; `0` asks the operating system to allocate a port |
| `SANDPOST_HTTP_PUBLIC_URL` | unset | Overrides `http.public_url`; HTTP or HTTPS origin browsers use through a reverse proxy, without a path. See [HTTPS behind a reverse proxy](#https-behind-a-reverse-proxy) |
| `SANDPOST_SMTP_BIND_ADDRESS` | `127.0.0.1` | SMTP interface address |
| `SANDPOST_SMTP_PORT` | `1025` | SMTP port; `0` asks the operating system to allocate a port |
| `SANDPOST_SMTP_AUTH` | `auto` | SMTP AUTH requirement: `auto` (optional on loopback, required elsewhere), `required`, or `optional` (explicit opt-in to unauthenticated mail on any address) |
| `SANDPOST_SMTP_TLS` | `auto` | SMTP TLS requirement: `auto` (with a certificate, required on non-loopback addresses and offered on loopback; without one, no TLS), `required` (needs a certificate), or `off` |
| `SANDPOST_SMTP_TLS_MODE` | `starttls` | `starttls` (clients upgrade with STARTTLS, ports 25/587) or `implicit` (TLS from the first byte, port 465; needs a certificate) |
| `SANDPOST_SMTP_TLS_CERTIFICATE` | unset | PEM certificate chain for SMTP TLS; overrides `smtp.tls_certificate`. Pair with the resolved private key |
| `SANDPOST_SMTP_TLS_PRIVATE_KEY` | unset | PEM private key for SMTP TLS; overrides `smtp.tls_private_key`. Pair with the certificate; an unreadable or mismatched pair stops startup |
| `SANDPOST_IMAP_ENABLED` | `true` | Enable the IMAP listener; set `false` to disable it while retaining all IMAP accounts and data |
| `SANDPOST_IMAP_BIND_ADDRESS` | `127.0.0.1` | IMAP interface address |
| `SANDPOST_IMAP_PORT` | `1143` | IMAP port; `0` asks the operating system to allocate a port |
| `SANDPOST_IMAP_TLS` | `auto` | IMAP TLS requirement: `auto` (with a certificate, TLS; STARTTLS mode requires it on non-loopback addresses; without one, clear text, with a warning in the logs on non-loopback addresses), `required` (needs a certificate), or `off` (no TLS, even with a certificate) |
| `SANDPOST_IMAP_TLS_MODE` | `implicit` | `implicit` (IMAPS, port 993) or `starttls` (port 143) |
| `SANDPOST_IMAP_TLS_CERTIFICATE`, `SANDPOST_IMAP_TLS_PRIVATE_KEY` | the SMTP pair | PEM certificate chain and key for IMAP; set both or neither. An unreadable or mismatched pair stops startup |
| `SANDPOST_IMAP_HOST` | bound address | Advertised host shown in IMAP connection instructions; blank after trimming uses the bound address |
| `SANDPOST_IMAP_MAX_CONNECTIONS` | `64` | Concurrent IMAP sessions (1 to 10000) |
| `SANDPOST_MCP_ENABLED` | `true` | Serve the MCP endpoint at `/mcp` on the HTTP listener; overrides `mcp.enabled`; exactly `true` or `false`. Access tokens are kept while it is disabled ([mcp.md](mcp.md)) |
| `SANDPOST_SMTP_ENDPOINT`, `SANDPOST_SMTP_ENDPOINTS` | removed | SMTP endpoints no longer exist; setting either fails startup with a migration hint |
| `SANDPOST_DATA_DIRECTORY` | platform data directory | Local data directory; overrides `storage.data_directory` in the configuration file; blank after trimming is treated as unset |
| `SANDPOST_DATABASE_PATH` | `<data directory>/sandpost.sqlite3` | SQLite file; overrides `storage.database_path`; blank after trimming is treated as unset |
| `SANDPOST_MAX_SCOPE_DEPTH` | `2` | Overrides `sandpost.max_scope_depth`; nonnegative maximum depth, roots are depth zero |
| `SANDPOST_LOG_LEVEL` | `info` | Overrides `sandpost.log_level`; tracing filter for standard error, e.g. `info,sandpost_application=debug` |
| `SANDPOST_LOG_FILE_LEVEL`, `SANDPOST_LOG_RETENTION_DAYS`, `SANDPOST_LOG_MAXIMUM_MEGABYTES` | see [logging.md](logging.md#retention) | Override `[logging]`: what the log files contain and how long they stay |
| `SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES` | `false` | Overrides `link_check.allow_internal_addresses`; exactly `true` lets link checks request loopback, private, link-local and other non-public addresses |
| `SANDPOST_SPAM_CHECK_CATALOG` | unset | Overrides `spam_check.catalog`; blank is treated as unset |
| `SANDPOST_SPAM_CHECK_CATALOG_UPDATES` | `true` | Overrides `spam_check.catalog_updates`; exactly `true` or `false` |
| `SANDPOST_SPAM_CHECK_RULES_DIRECTORY` | unset | Overrides `spam_check.rules_directory`; blank is treated as unset |
| `SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES` | `false` | Overrides `personas.allow_internal_addresses`; exactly `true` lets Persona opens and clicks request non-public addresses |
| `SANDPOST_PERSONAS_MAXIMUM_WAIT_SECONDS` | `600` | Overrides `personas.maximum_wait_seconds`; longest single PersonaScript `wait`, at most three quarters of the execution timeout |
| `SANDPOST_PERSONAS_EXECUTION_TIMEOUT_SECONDS` | `1800` | Overrides `personas.execution_timeout_seconds`; whole execution from its first start, 4–86400 |
| `SANDPOST_PERSONAS_CONCURRENT_EXECUTIONS` | `64` | Overrides `personas.concurrent_executions`; active executions including waiting ones, 1–1024 |
| `SANDPOST_PERSONAS_CONCURRENT_REQUESTS` | `8` | Overrides `personas.concurrent_requests`; Persona HTTP requests in flight instance-wide, 1–256 |
| `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES` | `false` | Overrides `outbound.allow_internal_addresses`; exactly `true` lets SMTP Outbounds reach loopback, private and other non-public addresses |
| `SANDPOST_OUTBOUND_CONCURRENT_DELIVERIES` | `4` | Overrides `outbound.concurrent_deliveries`; delivery attempts at once, 1–64 |
| `SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS` | `8` | Overrides `outbound.maximum_attempts`; attempts before deferred recipients fail, 1–100 |
| `SANDPOST_OUTBOUND_RETRY_DELAY_SECONDS` | `60` | Overrides `outbound.retry_delay_seconds`; first retry delay, doubling up to one hour, 1–86400 |
| `SANDPOST_OUTBOUND_SECRET_KEY_FILE` | `<data directory>/outbound-secret.key` | Overrides `outbound.secret_key_file`; key encrypting SMTP Outbound passwords, created when missing; relative paths resolve against the data directory |


All entry points read the optional `~/.sandpost/config.toml` (`%USERPROFILE%\.sandpost\config.toml` on Windows); `SANDPOST_CONFIG` selects another file. The discovered default file may be absent, but a file named explicitly by `SANDPOST_CONFIG` must exist. Environment variables override TOML values, which override defaults. Listener configuration uses these fields:

```toml
[sandpost]
log_level = "info"
max_scope_depth = 2

[http]
bind_address = "127.0.0.1"
port = 8025
# public_url = "https://mail.example.com"

[frontend]
# proxy_url = "http://frontend:8080"

[smtp]
bind_address = "127.0.0.1"
port = 1025
auth = "auto"
tls = "auto"
tls_mode = "starttls"
# tls_certificate = "certs/smtp-chain.pem"
# tls_private_key = "certs/smtp-key.pem"

[imap]
enabled = true
bind_address = "127.0.0.1"
port = 1143
tls = "auto"
tls_mode = "implicit"
# tls_certificate = "certs/imap-chain.pem"
# tls_private_key = "certs/imap-key.pem"
# host = "imap.example.test"
max_connections = 64

[mcp]
enabled = true

[storage]
data_directory = ""
database_path = "sandpost.sqlite3"

[link_check]
allow_internal_addresses = false

[spam_check]
catalog_updates = true
# catalog = "/path/to/catalog.json"
# rules_directory = "/path/to/rules"

[personas]
allow_internal_addresses = false
maximum_wait_seconds = 600
execution_timeout_seconds = 1800
concurrent_executions = 64
concurrent_requests = 8

[outbound]
allow_internal_addresses = false
concurrent_deliveries = 4
maximum_attempts = 8
retry_delay_seconds = 60
# secret_key_file = "outbound-secret.key"
```

`[link_check].allow_internal_addresses` (boolean, default `false`) decides whether manual link
checks may contact non-public destinations such as `localhost`, RFC 1918 networks, link-local
cloud metadata addresses or unique-local IPv6. Leave it off on shared or network-reachable
instances: when off, such links are reported as inconclusive without any request. Enable it on a
trusted single-developer machine to verify links to local applications.

Owners install spam engines from **Administration → Spam**: Sandpost downloads the package its catalog
lists for this system, checks size and SHA-256, extracts it below `<data directory>/spam-engines/`,
starts it once as a test and only then uses it. An engine runs with Sandpost's own privileges and reads
the messages.

At every start Sandpost downloads, in the background, the catalog of the latest release of
`sandpost-spam-engine` from GitHub and offers what it lists.
An engine has one switch and one version in use, but several versions can be downloaded side by side. The
first one downloaded is used and turned on; another only becomes available until an Owner chooses it. Before
changing version Sandpost lets the new one check the user's rules and keeps the current one if they have
problems. Removing the version in use hands over to the newest one left, and without any the engine is off.
An update is only a newer revision of the same version (`4.0.3-2` to `4.0.3-3`), which replaces its package;
an older revision is never offered. Nothing is installed
without an Owner's click. Offline, or when the downloaded catalog is not valid, Sandpost uses the copy
compiled into it. `catalog_updates = false` keeps to that copy and makes no request.
The catalog is trusted because it comes from that repository over HTTPS: it is **not signed**, so whoever
can publish there decides which program is offered. Its archives must belong to that repository's releases.

What is installed does not depend on the catalog: an engine or version that the catalog no longer lists
keeps working and can be configured and removed. After its removal it cannot be downloaded again.

`[spam_check].catalog` replaces both catalogs with a local file, whose archives may also be paths relative
to that file: point it only at packages you trust.

`crates/sandpost-spam-check/catalog.json` is the compiled copy, never edited by hand.
`yarn spam-engines:update` replaces it with the catalog of the latest release, or of the one given
(`yarn spam-engines:update v0.1.0`), after checking size and SHA-256 of every archive. The command-line,
macOS and Windows builds of a release do it before compiling and fail if they cannot; the container and
local builds compile the committed copy.

The user's rules are read from the general to the specific, and the last one read wins: `~/.sandpost/<engine>`
for every version, then its folder `4` for every 4.x, then `4.0.3` for that version alone. An empty folder
changes nothing. The first gets commented examples at the first installation; none is ever deleted. A package
whose descriptor does not declare `custom_rules.layers` reads only the first.
`rules_directory` replaces `~/.sandpost`. Up to `0.6.0-beta.2` the folder was `~/Sandpost/<engine>/rules`:
nothing is read or moved from there. Changes apply from the next check. Rules can load plugins, so
whoever can write there can run code: the browser shows the folder but cannot change it. An Owner can
leave out the rules that come with an engine when its descriptor allows it; then only the user's count.
Relative paths start from the data directory. A message is checked by every enabled
engine with its version in use, each in its own process and shown in its own panel of the **Spam** tab: results are never merged
or compared, and one that fails leaves the others alone. Green, yellow and red, always with an icon and
a sentence, follow the engine's own verdict and threshold; yellow is the last fifth before the threshold. Without an enabled engine the tab says so, and
sends Owners to **Administration → Spam**. Connecting to an external server such as `spamd` is not implemented.

`[personas]` bounds Persona executions; each field is independently overridden by its
`SANDPOST_PERSONAS_*` variable and invalid combinations stop startup. `allow_internal_addresses`
has the same meaning and advice as for link checks, but applies to Persona image loads and clicks.
Scripts whose waits along any path exceed three quarters of `execution_timeout_seconds` are
rejected when saved. See [personas.md](personas.md).

`[outbound]` bounds external delivery through SMTP Outbounds; each field is independently overridden
by its `SANDPOST_OUTBOUND_*` variable and invalid values stop startup. The key file is created with
owner-only permissions on first start and must be backed up with the database; a malformed key file
stops startup instead of being replaced. See [outbound.md](outbound.md).

Global application settings live in `[sandpost]`. `max_scope_depth` is a nonnegative
integer: `0` allows only root scopes, and omission defaults to `2` (root at depth
zero, children at one, grandchildren at two). Set a larger value for deeper trees.
Startup validates persisted scopes against this limit, so an existing deeper tree
requires an explicit larger limit; no scopes are deleted or rewritten.
`log_level` defaults to `"info"` and accepts tracing filters, including `off`,
`error`, `warn`, `info`, `debug`, `trace`, or per-target directives such as
`"info,sandpost_application=debug"`. Each corresponding environment variable
overrides its TOML field independently. Unknown keys and invalid types fail
configuration parsing; the CLI also rejects malformed tracing filters at startup.
`[frontend].proxy_url` is optional and accepts an HTTP or HTTPS origin with a DNS
name or IP address, using port 80 or 443 by default, with root path only and no
credentials, query, or fragment. HTTPS validates the certificate and hostname
against the system trust store. The CLI
`--frontend-proxy-url` option overrides this TOML value. No environment variable
configures the frontend proxy.

HTTP, SMTP, and IMAP resolve each bind address and port independently from environment variables, TOML, then defaults. SMTP listener settings are never stored in the database or changed through management APIs. The SMTP API reports `configuration` as its listener source, the configured address, and the actual bound address. Without an attached runtime, its address and listener status are null. Port `0` is supported for all listeners and reports the allocated port.

#### HTTPS behind a reverse proxy

The web interface and API speak plain HTTP; a reverse proxy such as Caddy or Traefik terminates
HTTPS. Set `http.public_url` or `SANDPOST_HTTP_PUBLIC_URL` to the address users open, for example
`https://mail.example.com`; the MCP page shows it as the server address too. Without it, browser changes through the proxy fail with
`same_origin_required`, because the request reaches Sandpost as HTTP.

- Cookie-authenticated changes are accepted from the public origin. Direct access through another
  host, such as `http://127.0.0.1:8025`, keeps working; a clear-text page on the public host does not.
- With an HTTPS public URL every session cookie is `Secure`, so signing in through plain HTTP on
  another machine no longer keeps a session.
- `X-Forwarded-*` headers are ignored, and the proxy may preserve or replace `Host`.
- The value must be an origin without credentials, path, query or fragment; anything else stops
  startup. Serving Sandpost under a subpath is not supported.

The proxy must not buffer `/api/v1/events`, which streams live updates. Requests to `/mcp` can take up
to 60 seconds, so its read timeout must be longer. A minimal Caddyfile:

```caddyfile
mail.example.com {
	reverse_proxy 127.0.0.1:8025
}
```

SMTP and IMAP do not pass through an HTTP proxy: configure their certificates as described below.

SMTP security settings can be configured in TOML or independently overridden by their environment variable:

| Environment variable | TOML field | Allowed values | Meaning and default |
| --- | --- | --- | --- |
| `SANDPOST_SMTP_AUTH` | `smtp.auth` | `auto`, `required`, `optional` | `auto` makes AUTH optional on loopback and required elsewhere; `required` always requires AUTH; `optional` permits unauthenticated mail on any address. Default: `auto`. |
| `SANDPOST_SMTP_TLS` | `smtp.tls` | `auto`, `required`, `off` | `auto` uses no TLS without a certificate, otherwise STARTTLS is required on non-loopback and offered on loopback; `required` requires TLS on every address and needs a certificate; `off` disables TLS. Default: `auto`. |
| `SANDPOST_SMTP_TLS_MODE` | `smtp.tls_mode` | `starttls`, `implicit` | `starttls` upgrades after the greeting; `implicit` encrypts from the first byte. Default: `starttls`. |
| `SANDPOST_SMTP_TLS_CERTIFICATE` | `smtp.tls_certificate` | File path | PEM certificate chain; default: absent. Pair it with the resolved SMTP private key. |
| `SANDPOST_SMTP_TLS_PRIVATE_KEY` | `smtp.tls_private_key` | File path | PEM private key; default: absent. Pair it with the resolved SMTP certificate. |

TOML enum values are strict canonical lowercase strings; invalid values, unknown keys, or other invalid configuration fail startup without fallback. Environment parsing retains its existing normalization. TLS `required` or `implicit` requires a certificate and private key unless TLS is `off`; a certificate and key must be supplied together after independently resolving environment overrides over TOML. With `auto`, no certificate means plaintext; with a certificate, STARTTLS is required on non-loopback addresses and offered on loopback. Implicit mode encrypts from the first byte. SMTP listener address and security settings are resolved independently from configuration. Relative TOML certificate/key paths resolve from the configuration file's directory; relative `SANDPOST_SMTP_TLS_CERTIFICATE` and `SANDPOST_SMTP_TLS_PRIVATE_KEY` paths resolve from the working directory. Absolute paths are used unchanged.

IMAP settings can be configured in TOML and each field is independently overridden by its corresponding `SANDPOST_IMAP_*` variable:

| Environment variable | TOML field | Allowed values | Meaning and default |
| --- | --- | --- | --- |
| `SANDPOST_IMAP_TLS` | `imap.tls` | `auto`, `required`, `off` | TLS policy. `auto` uses TLS when a certificate pair exists; with `starttls`, TLS is required off-loopback, and without a pair IMAP works in clear text, with a warning in the logs off-loopback. `required` needs a pair; `off` never uses TLS, even with a pair. Default: `auto`. |
| `SANDPOST_IMAP_TLS_MODE` | `imap.tls_mode` | `implicit`, `starttls` | `implicit` encrypts from the first byte; `starttls` upgrades after the greeting. Default: `implicit`. |
| `SANDPOST_IMAP_TLS_CERTIFICATE` | `imap.tls_certificate` | File path | PEM certificate chain. Default: the resolved SMTP certificate path when both IMAP pair fields are absent. |
| `SANDPOST_IMAP_TLS_PRIVATE_KEY` | `imap.tls_private_key` | File path | PEM private key. Default: the resolved SMTP key path when both IMAP pair fields are absent. |
| `SANDPOST_IMAP_HOST` | `imap.host` | Host string | Advertised host in connection instructions; blank after trimming uses the bound address. Default: bound address. |
| `SANDPOST_IMAP_MAX_CONNECTIONS` | `imap.max_connections` | Integer, 1–10000 | Maximum concurrent IMAP sessions. Default: `64`. |

IMAP TLS policy strings in TOML must be lowercase canonical values; invalid values, unknown keys, or invalid types fail startup without fallback. Defaults apply only to omitted fields. Environment variables override their corresponding TOML fields independently. The IMAP certificate and private-key values are independently merged from environment and TOML, then must either both be present or both absent; an incomplete dedicated pair is an error and does not borrow the missing half from SMTP. If neither IMAP value is supplied, the complete resolved SMTP pair is used. Relative IMAP certificate/key paths in TOML resolve from the configuration file's directory; relative `SANDPOST_IMAP_TLS_CERTIFICATE` and `SANDPOST_IMAP_TLS_PRIVATE_KEY` paths resolve from the working directory. Absolute paths are unchanged.

The removed `SANDPOST_HTTP_LISTEN`, `SANDPOST_SMTP_LISTEN`, and `SANDPOST_IMAP_LISTEN` variables are rejected at startup with migration errors; use the corresponding bind-address and port variables, and `SANDPOST_IMAP_ENABLED=false` to disable IMAP. Disabling IMAP does not delete or modify accounts, folders, flags, or message data.

Bind addresses accept IPv4 or unbracketed IPv6 literals (for example `::1`); ports
must be integers from 0 to 65535. `SANDPOST_IMAP_ENABLED` accepts exactly `true` or
`false`. Binding `0.0.0.0` exposes the listener on all IPv4 interfaces and does not
provide TLS or change authentication policy. Definite address conflicts among
HTTP, enabled IMAP, and SMTP fail validation before startup;
the same port on distinct interfaces is allowed. Cross-family wildcard overlap
depends on the operating system and is checked by binding. SMTP bind errors stop startup.

`SANDPOST_DATA_DIRECTORY` overrides that value; when neither is specified, macOS uses `~/Library/Application Support/Sandpost`, Windows uses `%APPDATA%\Sandpost` (RoamingAppData), and Linux uses `$XDG_DATA_HOME/sandpost` or `~/.local/share/sandpost`. If the platform data directory cannot be determined, the fallback is `data` relative to the working directory. An empty or whitespace-only `data_directory` means the platform default; a bare `data_directory =` is invalid TOML. A relative `storage.data_directory` resolves against the directory holding the configuration file, with no tilde or environment-variable expansion. `storage.database_path` selects the SQLite file and `SANDPOST_DATABASE_PATH` overrides it: relative database paths resolve against the effective data directory, absolute paths are used unchanged, and the default is `sandpost.sqlite3` inside that directory. The database path must be a string; invalid types fail startup. The optional config is never created automatically; malformed, unreadable, or unknown fields and invalid types fail startup. Restart is required for changes. Browser preferences remain in Electron's userData directory.

The unified default does not migrate or move existing data. Existing CLI `~/.sandpost` data, relative `data/`, and Electron `SandPost` data remain where they are. Select an existing directory with `SANDPOST_DATA_DIRECTORY` or move the complete directory yourself.

Malformed configuration, a missing file named by `SANDPOST_CONFIG`, invalid persisted topology/filter, failed migrations, removed SMTP endpoint variables, search writer-lock conflicts, HTTP/IMAP bind errors, unusable SMTP or IMAP certificates (checked before storage opens), and SMTP bind errors stop startup. SQLite is authoritative; Tantivy is recovered/rebuilt as a derived index.

The embedded runtime revalidates configuration before opening storage or binding
listeners, including settings edited after environment parsing. Both entry paths
enforce the same TLS requirements, network IMAP plaintext opt-in, IMAP connection
limits, and advertised-host validation.

Shutdown cancels pending HTTP handlers and active response streams, including SSE.
Transport draining and search-writer cleanup share a six-second host deadline.
Cleanup runs on a separate thread; if retained work or synchronous disposal exceeds
the deadline, shutdown returns a timeout and cleanup continues in the background,
retaining writer ownership until release is safe.

SMTP is a bounded capture server with selected RFC behavior, not universal compliance: SMTP command/reply (RFC 5321), SIZE (1870), 8BITMIME (6152), AUTH framing (4954), PLAIN (4616), LOGIN, STARTTLS (3207), implicit TLS (8314), enhanced status codes (2034), and trace fields (3848). EHLO advertises PIPELINING, SIZE, 8BITMIME, ENHANCEDSTATUSCODES, configured STARTTLS, and permitted AUTH. Unknown commands return 500, unsupported standard commands 502, malformed commands 501, and VRFY 252 without mailbox confirmation.

Limits: 10 MiB/message, 100 recipients/transaction, 32 concurrent sessions (excess gets 421), 3 failed AUTH attempts/session, 300-second network read/write, 60-second handler, 30-second TLS handshake, and 15-minute session. Lines: ordinary commands 512 bytes including CRLF; extended MAIL 1,038; AUTH continuations 12,288; unstuffed DATA 1,000; replies 512. EHLO is required for AUTH/ESMTP parameters and HELO/EHLO before MAIL. Envelope paths are strict ASCII; local-part case is preserved and domain lowercased. Bare Postmaster resolves to `Postmaster@<server_name>` (default `sandpost.localhost`). Duplicate/malformed parameters, AUTH base64, and AUTH xtext fail. SIZE applies before trace fields; capture prepends `Return-Path`/`Received`, removes earlier Return-Path fields, and preserves body/attachments.

Accept errors retry. Shutdown releases the port and bounds async draining, but blocking MIME parsing can retain a session lease past shutdown. Handler cancellation/timeout cannot undo side effects or guarantee exactly-once effects. External delivery happens only through Owner-configured SMTP Outbounds and scope routing actions ([outbound.md](outbound.md)); omitted capture extensions include SMTPUTF8, CHUNKING/BDAT, DSN, EXPN, TURN, ETRN, ATRN, BURL, and client-certificate authentication.

#### SMTP TLS and access credentials

SMTP uses rustls. STARTTLS-required sessions cannot AUTH (`538`) or MAIL (`530`) before upgrade; the client greets again afterward and prior plaintext auth is cleared. Pipelined commands behind STARTTLS close the connection. TLS policy follows the bound address and is reported as none, optional/required STARTTLS, or implicit TLS. Certificates load at startup; rotation needs restart.

SMTP accesses are global credentials, unrelated to Sandpost users, scopes, or visibility; only Owners manage them. Passwords are 32 secure-random characters from an unambiguous alphabet (~185 bits). Only salted Argon2id PHC hashes are stored (19 MiB, 2 iterations, 1 lane). Plaintext appears once in a `Cache-Control: no-store` create/rotate response; listings/status/server responses and logs contain no password/hash. Rotation immediately invalidates the prior password. AUTH uses dummy-hash verification for unknown usernames and at most four concurrent verifications; disabled credentials fail, use time is recorded at most once/minute, and every delivery rechecks existence/enabled/hash (failure 554). Mail from all accepted sources joins the same pool; source credential is not stored on the message.

Each access requires TLS or not and allows one or both of PLAIN/LOGIN (at least one; new accesses allow both and do not require TLS through API). Rules are checked after password verification to avoid username disclosure. TLS-only clear-text use returns `538 5.7.11`; disallowed mechanism `534 5.7.9`; neither counts as a failed attempt. Tightened rules reject delivery from stale sessions with 554. UI defaults new access to TLS-only when server encryption is available and warns when no certificate can support that choice. SMTP accesses cannot be renamed; create another access.

#### IMAP accounts

Every user can create up to 25 personal IMAP credentials with a unique username,
ephemeral generated password, Argon2id hash, enabled state, and explicit Mirror or
Independent mode. Mirror shares primary Web folder hierarchy, copies, supported flags,
Trash, smart results and permanent removals. Independent owns a snapshot of current
primary history and normal organization, its own flags/Trash and account smart definitions.
Later arrivals enter dormant Independent retention even while Mirror is active. Mode
switches preserve state and revoke connected sessions; clients reconnect into the other
UID namespace. Current owner authorization always bounds both modes.

Normal CREATE/RENAME/DELETE affect the active view. Hierarchy parent renames preserve
UIDs and descendants. Deleting a folder trashes only otherwise-unfiled occurrences;
other normal copies survive. Smart SELECT permits only Seen updates; membership changes
and non-Seen STORE are refused. APPEND only accepts, and drops,
the client's copy of already captured mail; imports and drafts are refused. Deleted is a local
occurrence marker; EXPUNGE promotes surviving copies, moves a final normal occurrence
to active-view Trash, and releases a final Trash occurrence. Independent deletion never
modifies primary/peer state. Credential deletion removes private state and can collect
content retained by no other view. Full contract: [imap.md](imap.md).

Web normal folders use `GET/POST /api/v1/folders`, `PUT/DELETE /api/v1/folders/<id>` and
`GET /api/v1/folders/<id>/messages`; the body is `{ name, icon? }`, while the legacy exposure
field remains accepted. Every Mirror sees them; Independent receives its own initial
snapshot only. Web MOVE uses `POST /api/v1/messages/placement` with `{ identifiers,
folderIdentifier }` (null means Inbox). Web COPY preserves sources through
`POST /api/v1/messages/copy` with the same body. Batches are limited to 256 messages.
Read status and supported flags belong to primary state and synchronize with Mirror.
`POST /api/v1/messages/seen` accepts `{ identifiers, seen }`; `/messages/flags` accepts
`{ identifiers, operation, flags }`, where operation is add/remove/replace and flags are
Seen/Answered/Flagged/Draft/keywords. Deleted remains occurrence-only and is refused
by the primary flags API. Summaries expose those shared flags.

Deleting outside Web Trash moves the underlying message there without confirmation
(`POST /api/v1/messages/trash`, max256, returns `{ trashed }`; Viewer denied). It leaves
ordinary smart/search results. `GET /api/v1/trash/messages` lists primary Trash; MOVE
restores mail. Deleting in Trash uses explicit permanent DELETE after confirmation;
Empty Trash (`DELETE /api/v1/trash`) releases the primary view. Independent references
retain content separately. Electron mirrors the same operations through trusted IPC.

Use the host/port, username/password, and security shown in the account's Connection tab. Default loopback is `127.0.0.1:1143`, no TLS (Apple Mail: uncheck Use TLS/SSL; Thunderbird: Connection security None, Authentication Normal password); otherwise choose SSL/TLS or STARTTLS as configured. Self-signed certificates require manual trust.

## HTTP API and frontend behavior

Public Rust and HTTP representations retain their existing field names.

Every authenticated user can check or recheck the links of readable messages, individually or
in batches of up to 256. This includes Viewers: checks store shared results but change no mail.
Mail access, scope assignments, personal filters and deletion state still govern message visibility.
All readers see the same stored results.

Roles serialize as `owner`, `member`, or `viewer`. Viewer mutation requests are rejected in the shared application layer for HTTP and native clients, including Seen/flags, Views, folders, moves/copies, Trash and IMAP management. Reads never mark a Viewer message as Seen; the interface skips automatic read-state updates. Viewer IMAP SELECT/FETCH is read-only. Query validation and authentication/logout remain available. Device-local language and appearance preferences remain available.

| Method and path | Result |
| --- | --- |
| `GET /api/v1/health` | Readiness including database and active index probes |
| `GET /api/v1/instance` | Public status `{ initialized, setupKeyRequired }`; never reveals the setup key |
| `POST /api/v1/setup/authorize` | Verify `{ setupKey }` and return a temporary `{ authorization }`; creates no Owner |
| `POST /api/v1/setup` | Complete first-owner setup using the setup key or temporary authorization in `setupKey`; the former name `bootstrapSecret` is still accepted |
| `POST /api/v1/login` | Verify credentials and issue a session |
| `GET /api/v1/session`, `POST /api/v1/logout` | Inspect/revoke the current session |
| `GET /api/v1/smtp/server` | Owners: read the configuration-owned SMTP listener address, runtime status, and AUTH/TLS state; no write operation is available |
| `GET/POST /api/v1/smtp/accesses` | Owners: list SMTP accesses (never secrets) or create one from `{ name, username?, requires_encryption?, allowed_mechanisms? }` (mechanisms `plain`/`login`); creation returns `{ access, password, server }` once with 201 |
| `PUT/DELETE /api/v1/smtp/accesses/<id>` | Owners: partially update `{ enabled?, requires_encryption?, allowed_mechanisms? }` or delete an access |
| `POST /api/v1/smtp/accesses/<id>/password` | Owners: regenerate the password and return it once; the previous one stops working immediately |
| `GET /api/v1/mcp/server` | Where programs reach the MCP endpoint: `{ enabled, url, public }` |
| `GET/POST /api/v1/access-tokens`, `DELETE /api/v1/access-tokens/<id>` | The caller's own access tokens for `/mcp`: list (never secrets), create from `{ name, permission, expires_in_days? }` (`read`/`organize`; returns `{ access_token, secret }` once), delete ([mcp.md](mcp.md)) |
| `POST /api/v1/messages/<id>/share` | Owners and Members: create the caller's public link to a readable message, or return the existing one: `{ id, token, message_id, owner_id, created_at }` |
| `GET /api/v1/message-shares`, `DELETE /api/v1/message-shares/<id>` | The caller's links, or everyone's for Owners, with owner name, subject, sender and `deleted_from_mailbox`; revoke one (204) |
| `GET /api/v1/message-shares/server` | Whether messages can be shared, and the configured public address: `{ enabled, public_url }` |
| `GET /api/v1/shared/<token>`, `…/raw`, `…/attachments/<index>` | **Public, no session.** The shared message, its original source and its attachments; 404 for every link that does not work, whatever the reason |
| `GET/POST /api/v1/scopes` | List assigned definitions for Members/Viewers, all definitions for Owners; only Owners create or update |
| `GET /api/v1/outbound/policy` | Owners: `{ allow_internal_addresses, maximum_attempts, retry_delay_seconds, credentials_available }` |
| `GET/POST /api/v1/smtp/outbounds` | Owners: list SMTP Outbounds (never passwords; `password_configured`, `routing_action_count`) or create one (201; disabled unless `enabled`; 409 duplicate name) |
| `GET/PUT/DELETE /api/v1/smtp/outbounds/<id>` | Owners: read, replace (an omitted password keeps the stored one) or delete (409 while routing actions reference it) |
| `PUT /api/v1/smtp/outbounds/<id>/enabled`, `POST /api/v1/smtp/outbounds/<id>/test`, `POST /api/v1/smtp/outbounds/test` | Owners: enable/disable; test the saved or an unsaved configuration (connect, TLS, AUTH, no mail) |
| `GET/POST /api/v1/scopes/<id>/routing-actions`, `PUT/DELETE /api/v1/routing-actions/<id>` | Owners: relay/forward actions of a scope `{ smtp_outbound_id, action_type, forward_recipients?, enabled? }` |
| `GET /api/v1/outbound/deliveries?status&before&limit`, `GET /api/v1/outbound/deliveries/<id>`, `POST …/<id>/retry`, `GET /api/v1/messages/<id>/deliveries` | Owners: delivery jobs with per-recipient status and attempt history, bounded by the Owner's own mail visibility; retry failed jobs |
| `POST /api/v1/scopes/preview` | Sample the newest mail an unsaved scope filter would select, with inherited filters and the caller's visibility |
| `POST /api/v1/query/validate` | Report the first DSL compilation error and its UTF-8 byte position without running the query |
| `PUT/DELETE /api/v1/scopes/<id>` | Owners: update/delete a scope |
| `GET /api/v1/scopes/<id>/assignments` | Owners: list users assigned to a scope |
| `PUT/DELETE /api/v1/scopes/<id>/assignments/<user>` | Owners: assign/unassign a user |
| `GET/POST /api/v1/views` | List Views for every role; create personal Views as Owner/Member and shared Views as Owner |
| `PUT/DELETE /api/v1/views/<id>` | Update/delete a View |
| `GET/POST /api/v1/users` | Owners: list/create users with a global role, `mail_access` (`all` or `scoped`, default `scoped`) |
| `PUT/DELETE /api/v1/users/<id>` | Owners: update the name, password, role, mail access, or delete a user |
| `GET /api/v1/inboxes` | Compatibility inbox surface backed by Views, including virtual Default Inbox |
| `POST /api/v1/inboxes` | Create a compatibility inbox/View (Owner/Member) |
| `GET /api/v1/messages?limit=50&before=<seq>&view_id=<uuid>&q=<DSL>` | Newest first, keyset pagination, max 100; authorization and caller deletion state enforced. Ordinary/view lists follow unfiled Web placement; q without a view is global search including filed mail |
| `GET /api/v1/search?q=<DSL>&limit=50&before=<seq>&view_id=<uuid>` | Authorized DSL query search; bounded keyset pages exclude the caller's deleted messages |
| `GET /api/v1/search/status` | Owner search synchronization status |
| `POST /api/v1/search/rebuild` | Owner derived-index rebuild |
| `GET /api/v1/messages/<uuid>` | Authorized normalized facts and attachment metadata, plus `html_generated` (true when there is no `text/html` part and `facts.html` was generated from the text, decided from the captured MIME on each read) and `inline_attachments` (attachment index by `Content-ID`, for `cid:` images; read from the captured MIME too); deleted messages return 404 |
| `GET /api/v1/messages/<uuid>/raw` | Authorized original captured `.eml`; deleted messages return 404 |
| `GET /api/v1/messages/<uuid>/html-check` | Authorized email client compatibility report of the original `text/html` parts (caniemail.com data): client `summary` (identical, with differences, with problems), Mailpit-style `weighted` percentages and per-feature support; `html_present` is false without one; bodies over 4 MiB return 400; deleted messages return 404 |
| `GET /api/v1/messages/<uuid>/spam-check` | Any reader: the enabled engines that would check the message, `[{ id, name, version }]`, empty without one; starts none of them |
| `GET /api/v1/messages/<uuid>/spam-check/<engine>` | Any reader: what one enabled engine says, `{ engine, report }`. `engine` tells how to read the number (`score.kind`, `spam_direction`, `decimals`) and whether `custom_rules` and `default_rules` took part; `report` has `score` (`value`, `threshold`, `minimum`, `maximum`), `engine_verdict` and `findings`, on the engine's own scale and never converted. Each request checks again, nothing is stored; 503 when the engine fails, 400 above 64 MiB, 404 for deleted or unauthorized messages and for engines that are not enabled |
| `GET /api/v1/spam/engines` | Owner: one entry per engine, of the catalog and installed: `id`, `name`, `enabled`, `version` in use, `default_rules`, `default_rules_optional`, `versions` newest first (`version`, `available` package when none is installed or a newer revision exists, `installed` package, `installation` with `stage`: `downloading` with `received`/`total`, `extracting`, `starting`, or `failed` with a `reason`) and the folders of the user's `rules`, general first (`version`: null, `4` or `4.0.3`; `directory`, `files`, `used` by the version in use) |
| `PUT /api/v1/spam/engines/<id>` | Owner: `{ enabled, default_rules, version }`; `version` is optional and must be downloaded. 400 without a version, or when the user's rules have problems with the new one, and nothing changes |
| `DELETE /api/v1/spam/engines/<id>` | Owner: delete every version and turn the engine off, keeping the user's rules; 409 during an installation |
| `POST /api/v1/spam/engines/<id>/versions/<version>` | Owner: start downloading a version or its update, returning 202; follow it in the list |
| `DELETE /api/v1/spam/engines/<id>/versions/<version>` | Owner: delete one version; if it was in use, the newest one left takes its place |
| `POST /api/v1/spam/engines/<id>/versions/<version>/rules/validate` | Owner: let a downloaded version check the rules it would use now, returning `{ valid, problems }` |
| `GET /api/v1/messages/<uuid>/link-check` | Any reader: the message's stored link check `{ message_id, running, started_at, checked_at, urls, omitted_links, summary, links }`, where `urls` lists every link found in the message (checked or not); never starts a check; deleted or unauthorized messages return 404 |
| `POST /api/v1/messages/<uuid>/link-check` | Any authenticated reader: start or join a background check of the message's links and return 202 with the same shape |
| `POST /api/v1/messages/link-check` | Any authenticated reader: `{ identifiers }` (1–256) starts background checks, returning 202 `{ started, already_running, skipped }`; unreadable or duplicate identifiers are skipped |
| `GET /api/v1/messages/<uuid>/attachments/<index>` | Authorized decoded MIME attachment bytes; deleted messages return 404 |
| `DELETE /api/v1/messages/<uuid>` | Persistently hide a visible message for the caller by any role but Viewer; already-deleted or unauthorized messages return 404 |
| `DELETE /api/v1/messages` | Persistently hide all currently visible messages for the caller; `{ deleted }` counts newly hidden messages |
| `GET /api/v1/events` | Authenticated SSE notifications for authorized mail |
| `POST /api/v1/messages/seen` | Set primary read status with `{ identifiers, seen }`, maximum 256; returns `{ changed }`; shared by Mirror accounts |
| `GET /api/v1/imap/server` | Any user: IMAP connection details `{ enabled, host, port, security, listen_address }` (`security` is `none`, `start_tls_optional`, `start_tls_required`, or `implicit`) |
| `GET/POST /api/v1/imap/accounts` | Every role may list; only Owners/Members may create: list the caller's IMAP accounts with `linked_views`, `folders`, and the exposed `mailboxes`, or create one from `{ name, username?, mode? (mirror by default) }`; creation returns `{ account, password, server }` once with 201 and `no-store` |
| `GET/PUT/DELETE /api/v1/imap/accounts/<id>` | The caller's own account: read, partially update `{ name?, enabled?, mode? }`, or delete (private state is removed; unreferenced mail may be collected); other users' accounts are 404 |
| `POST /api/v1/imap/accounts/<id>/password` | Regenerate the password and return `{ account, password, server }` once; the previous password and running sessions stop working |
| `POST /api/v1/imap/accounts/<id>/restore` | Clear legacy mailbox exclusions; preserves placement and cannot restore permanently released view references; returns `{ restored }` |
| `POST /api/v1/imap/accounts/<id>/folders` | Create an Independent account smart folder from `{ name, filter }`; canonical filter validation applies (400), names are account-local (409), maximum 100 folders. Legacy Mirror owner definitions remain compatibility-only |
| `PUT/DELETE /api/v1/imap/accounts/<id>/folders/<folder>` | Update or delete the Independent account smart definition; Mirror definitions are primary-owned |
| `GET/POST /api/v1/personas` | List the caller's Personas (`?owner=all`: every Persona, Owners only) or create one from `{ name, address, script, enabled? }` (Owner/Member; 409 for an address already used by any Persona, 400 with line/column for an invalid script or an address outside the caller's mail access); responses add `address_access` (`confirmed`, `per_message`, `denied`) and `last_execution` |
| `POST /api/v1/personas/validate` | Any user: validate `{ script }`, returning `{ valid, error: { message, position, line, column }, statements, longest_wait_milliseconds }` |
| `GET/PUT/DELETE /api/v1/personas/<id>` | Read, replace (owner only), or delete a Persona (owner, or any Persona for Owners; mail is kept); other users receive 404 |
| `PUT /api/v1/personas/<id>/enabled` | `{ enabled }` for the owner or an Owner; disabling cancels pending and running executions |
| `GET /api/v1/personas/<id>/messages?limit&before&q` | Readable mail whose envelope includes the Persona's address, newest first |
| `GET /api/v1/personas/<id>/executions?limit&before` | Executions whose messages the caller can read, newest first, each with `subject` |
| `GET /api/v1/personas/<id>/executions/<execution>` | One execution with its recorded steps and request outcomes |


Search `q` is always DSL at `/api/v1/search`; `messages.search` adapts literal text to `content contains <DSL string literal>`, and the native helper emits the equivalent canonical Content predicate. Vue normalizes its search box and calls `messages.list({ query })`, mapped to `GET /api/v1/messages?q=` or Electron `messagesList`. Message listing accepts `view_id` (or compatibility `inbox_id`) and DSL `q`. Search is global over physical mail, including filed mail; user tombstones and the user's Web Trash filter only that user's results. CLI maintenance is `sandpost search status` and `sandpost search rebuild`: status reads SQL without the writer lock, offline rebuild needs the installation lock and cannot run under a live runtime, while HTTP rebuild uses the running coordinator gate.

Health, instance status, setup authorization, first-owner setup, login, and shared messages (`/api/v1/shared/`) are public; static SPA routes are public and unknown API paths stay 404. Other API routes require a session; application services enforce roles and message visibility. Browser bearer tokens remain in memory; login also sets an `HttpOnly`, `SameSite=Strict` cookie for session restoration and SSE. Login accepts optional `rememberMe` (default `false` for HTTP). Without it, the cookie lasts for the browser session and the server session expires after 24 hours or a server restart. With it, the server stores only a SHA-256 token digest and the verified credential hash in SQLite, without a time expiry. The persistent cookie has a 400-day lifetime renewed by `GET /api/v1/session`; clearing cookies or exceeding that browser lifetime requires signing in again. Logout and account changes revoke durable sessions, and password hashes are revalidated on every request. Cookie-authenticated mutations require same-origin `Origin`. Electron defaults Remember me on and keeps its token in the host, restoring it from a persistent host cookie on launch; explicit logout clears the cookie and revokes the session.

SSE has bounded notifications and no durable replay: reload on `ready` (including reconnect) or `resync`. Placement/deletion changes send `resync` without IDs; notifications revalidate session. Message events carry public IDs and internal sequences, never bodies. Vue normalizes HTTP/Electron DTOs; native raw MIME crosses IPC as Buffer then Uint8Array.

New mail is announced with system notifications by the shared interface (`apps/frontend/src/runtime/notifications.ts`), from the `message` events above: every message the signed-in user can read, also while the window has the focus. Each shows sender and subject and opens the message when clicked, through `sandpost:window:show` in the desktop app; more than three arrived within a second become one count that opens the Inbox. The preference is saved on the device (`sandpost.notifications`): on from the start in the desktop app, while browsers ask in the user menu, whose button carries a dot until the user chooses. Yes opens the browser's own permission question; No, and refusing or dismissing the browser's question, save `false`, so it is not asked again. Settings can change it later. Limits: there is no push service, so nothing is announced while signed out, with no Sandpost tab open, or on macOS after closing the window; mail received while disconnected is not announced later. Browsers need HTTPS or localhost; Android browsers are not supported. Windows takes the app's identity from `setAppUserModelId`, which must match `appId` in `electron-builder.ts`. macOS asks the user's permission itself and refuses the unpackaged development Electron, so check notifications there in a packaged app outside the temporary folders.

IPC channels: `sandpost:inboxes:list/create`, `sandpost:views:list/save/delete`, `sandpost:messages:list/get/raw/search/html-check/spam-engines/spam-check/link-check/link-check:start/check-links/attachment/delete/move/copy/trash/seen/flags` (list accepts `viewId`/DSL `query`), `sandpost:folders:list/create/update/delete/messages`, `sandpost:trash:messages/empty`, `sandpost:admin:scopes:*`, `sandpost:admin:users:*`, `sandpost:admin:smtp:server:get`, `sandpost:admin:smtp:accesses:list/create/regenerate/update/delete`, `sandpost:admin:outbound:policy/list/get/create/update/enabled/delete/test/test-draft`, `sandpost:admin:spam:list/update/install/remove/remove-version/validate-rules/open-rules` (the last opens the folder the runtime names, never one from the window), `sandpost:admin:routing:list/create/update/delete`, `sandpost:admin:deliveries:list/get/retry/message`, `sandpost:admin:query:validate`, `sandpost:imap:server`, `sandpost:imap:accounts:list/get/create/update/delete/regenerate/restore`, `sandpost:imap:folders:create/update/delete` (caller-owned accounts), and
`sandpost:personas:list/get/create/update/enabled/delete/validate/messages/executions/execution`. Each suffix is a separate channel registered under `apps/desktop/src/main/ipc/`, one file per area. Main checks who calls (owned window, main frame, trusted origin) and forwards only the named arguments; the Rust runtime checks what is asked, with the same rules as the HTTP API. Do not repeat those rules in main: only what never reaches Rust (clipboard text, event subscriptions) is checked there. Generated SMTP access and IMAP account passwords cannot be chosen by a caller: the runtime ignores the field. Preload has no general invocation. Subscriptions use `sandpost:event`, without another domain event bus. The native preview additionally uses `sandpost:preview:show/layout/inspect/release/popover` (invoke) and `sandpost:preview:state/link` (main to renderer).

Electron production serves Vue through `sandpost://app` with local SPA fallback; renderer operations never use runtime HTTP, which remains available to external tools. NativeRuntime applies shared environment settings and defaults desktop data to Electron's platform user-data path. Main starts it before a window and retains it when macOS windows close; on quit it awaits its shutdown, or leaves it running (see [Running in the background](#running-in-the-background)). `wait` propagates listener failures; `nextEvent` awaits Rust broadcast without polling, lag becomes `resync`, and cancel/shutdown resolves pending receives with null. Preload subscribes after attaching listeners, signals ready after acknowledgement, and removes listeners on unsubscribe.

The shared browser/Electron frontend uses Vue I18n in Composition API mode for English (`en`), French (`fr`), Italian (`it`), Spanish (`es`), German (`de`), and Danish (`da`). Catalogs are TypeScript default exports in `apps/frontend/src/i18n/<lang>/<domain>.ts`, with matching keys and named interpolation parameters across languages. The initial language prefers `sandpost.locale` in local storage, then the first supported browser language (including regional variants), then English. A language selector is available during login/setup and in the account menu. Switching updates the interface, document `lang`, dates, numbers, and folder sorting without reloading, and persists where storage is available. English is the translation fallback. Mail content, user-defined names, protocol identifiers, and query syntax remain unchanged; backend-provided error details and diagnostics retain their original text. Catalog parity, interpolation, message compilation, locale selection, and persistence are covered by frontend tests.

The persistent Vue shell has Mail (Inbox, Trash, address inboxes, Smart Folders, manual Folders), Personas and admin pages; its + menu creates a Smart Folder, address inbox, or manual folder. Manual folder deletion identifies exposed accounts and confirms messages return to fallback. Messages can move to folders/Inbox/Trash; Trash offers Empty Trash from its list header and its sidebar menu, and the Inbox sidebar menu offers deleting all readable mail; both confirm first. Users/Scopes/SMTP appear only to Owners, SMTP opening to Inbound (`/admin/smtp-access`) and Outbound (`/admin/smtp-outbound`); IMAP appears to all users. Footer shows event state only while connecting/offline and offers language/appearance/settings/sign-out. The Settings page (`/settings`, every role; `Cmd+,` or `Ctrl+,` in the desktop app) sets the light/dark/system mode, the theme (every theme of the shared library, with Sandpost first and shown until another is picked; North Foundry takes its place with a library version that lacks it), the accent for themes that have any, new mail notifications, and the language, all saved on the device and applied immediately. Narrow screens use a drawer; Cmd/Ctrl+B toggles it on desktop. The desktop app opens with an animation of under four seconds, the same in every theme, in which a blue sandstorm fills the window and forms the mark, which then crumbles into gold sand that fills the window and blows away over the app loading behind it (`features/splash`, drawn with WebGL 2 in a worker): once per launch, skipped with a click or a key, never with reduced motion or in a hidden window, and switched off for the device in Settings (desktop only).

Share, in the message toolbar, opens a dialog that shares nothing by itself: it says what a link shows,
and Create link makes it. A message already shared shows its link, to copy, open or revoke. The dialog warns when the link opens only on this computer. Links start
with `http.public_url` when it is configured, otherwise with the address the browser has open.
Shared (`/shared`), below Trash, lists the links with their state, including messages deleted from mail
that a link still keeps. `/s/<token>` is the public page: it skips the setup and login checks, shows the
message with its HTML, text, headers, attachments and `.eml`, isolates HTML like the inspector, and has
one page for every link that does not work. Its responses are never cached or indexed and send no
referrer. The desktop app, whose server other people cannot reach, turns off the public routes as well
as the interface: the native runtime sets `message_sharing_enabled` to false, and no configuration changes it.

The Personas section below Mail lists the caller's Personas as filtered mail views (disabled ones
with a pause icon) and offers create, edit, enable/disable, activity, copy address and confirmed
delete; Viewers only see their own existing Personas. A Persona view reuses the message list and
viewer for readable mail whose envelope includes its address; its header shows the whole address,
disabled state and an access hint, with icon buttons beside the name for Activity (a side sheet of runs, refreshed while unfinished,
and each run's steps, image and click requests, errors and a link to the message) and Edit. The
Persona dialog has a General tab (name, address, icon, enabled state) and a Script tab; the CodeMirror PersonaScript
editor highlights statements and, inside conditions, query words, shows line numbers, completes
statements, and underlines the server's first diagnostic with its line. The mock client stores
Personas but never runs them. See [personas.md](personas.md).

Manual folder and Smart Folder dialogs offer a searchable Lucide icon picker with a
default/reset choice. Address inboxes have an edit action for their name and icon;
the receiving address and canonical recipient filter remain unchanged. The stored
icon appears in both navigation and the message-list heading, and follows the
definition across browser and Electron sessions. Shared View icons share the View's
administrative ownership. The nullable `icon` field is accepted on Views and Web
folder bodies; null uses the kind's default. Icon names are lowercase ASCII
kebab-case, at most 64 characters. Unknown names remain stored and render the
kind's default, allowing catalog changes without breaking older definitions.

Folder/search are encoded in `/mail?folder=<view id>&q=<search>` and preserved on `/mail/<message id>`. The dense two-line list supports All/Unread, refresh, arrows and j/k; selection supports Shift ranges, Cmd/Ctrl-click, and Cmd/Ctrl+A over loaded rows. Delete/Backspace, swipe, header, and inspector actions move mail to Trash immediately; inside Trash they delete permanently after confirmation. With the mouse, a row, or the whole selection it belongs to, can be dragged onto Inbox, Trash or a manual folder in the sidebar; viewers cannot drag. Bulk DELETE uses bounded concurrency; partial failures remain selected for retry. Selection clears on folder/search change. Keyset paging loads near the end with an explicit “Load older messages” control. Inspector tabs show isolated HTML (only when present) and Plain text; Headers copies all or downloads `.eml`; Attachments, shown only when present, downloads decoded MIME parts; Compatibility, shown only when the message has an original HTML part (not `html_generated`), loads the HTML check on first open.

The HTML compatibility check (`sandpost-html-check`) reads the original `text/html` parts from captured MIME, never markup generated from plain text, so a plain-text message reports `html_present: false`. It detects caniemail HTML, CSS and image features in elements and attributes, `<style>` rules and `style` attributes, ignoring style rules whose selectors (without interaction pseudo-classes and pseudo-elements) match no element; nested or otherwise uncheckable selectors are reported as `selector_unverified`. Image formats come from `data:` media types or URL path extensions, ignoring query strings. Linked stylesheets are counted in `external_stylesheets` and never downloaded. Support codes are read strictly (`y #n` is supported with a note, `u` is unknown). Each client is a caniemail family/platform pair, flagged `main` for the families most recipients use (Apple Mail, Gmail, Outlook, Yahoo, Samsung Email). Using each client's latest tested version over scored features, a client has problems when a feature the layout or content depends on is `n`, renders with differences when it only lacks graceful features or has `a` (partial) results, is identical when every known result is `y`, and is untested without data; `summary` counts these over all clients. Graceful features (`graceful: true`) only cost an enhancement, accessibility metadata or a cosmetic detail: a maintained list (media queries and their features, `color-scheme`, interaction pseudo-classes, animations and transitions, `border-radius`, shadows, ARIA/`role`/`lang`/`dir`) plus any feature whose every occurrence is inside `@media`/`@supports`/`@keyframes` or a rule whose applicable selectors all need an interaction state such as `:hover`. Document-structure features that clients strip without breaking the message (`<body>`, doctype, `<link>`, `<style>`, HTML and CSS comments) are reported with `scored: false` and excluded from every score; rules inside `<style>` still count through their own features. The secondary `weighted` score follows Mailpit: each scored feature's share of clients without full support is weighted by its occurrences over `element_count` (elements inside `<body>`, capped at 1), the worst weighted unsupported and partial shares decide, and supported is the remainder; each feature's `impact` uses the same weighting. Features are ordered scored first, breaking before graceful, then by impact. The Vue tab leads with "works in X of Y clients" (identical plus with differences), then identical/differences/problems counts and the weighted score as a secondary line. It lists Problems and Differences separately, keeps unscored and fully supported features in collapsed sections, and recomputes everything for its Main/All client scope (Main by default), Desktop/Webmail/iOS/Android filter and optional older versions, persisting the filter in local storage. Descriptions and notes render a safe markdown subset (inline code, http(s) links) without `v-html`. The snapshot in `crates/sandpost-html-check/data/caniemail.json` is MIT-licensed (notice in `data/CANIEMAIL-LICENSE`); refresh it with `yarn caniemail:update`, which validates the download and runs the crate tests, including the check that every detector slug exists. Dialogs are accessible; narrow layouts switch between list and inspector.

Link checks (`sandpost-link-check`) run only on explicit request; opening a message only reads stored results. A check extracts the distinct absolute `http`/`https` links of the message's markup body (`<a href>`, `<area href>`) and text body (bare URLs, trailing sentence punctuation removed), normalized with WHATWG URL parsing and without fragments, in first-appearance order; at most 200 are verified and the rest are counted as `omitted_links`. The Rust server sends `HEAD`, retrying with `GET` when `HEAD` answers 4xx/5xx (never reading a body), follows up to 10 redirects manually (loops, unsupported schemes and excess redirects fail), and limits each link to 25 seconds (5 s to resolve, connect or complete TLS; 10 s for response headers). Each host name is resolved once per request and the connection uses only those validated addresses; if any address is loopback, private, carrier-grade NAT, link-local, multicast, documentation, benchmarking, reserved or an IPv4-mapped, NAT64 or 6to4 form of one, the link is refused without a request, including after redirects. HTTPS uses the system trust store over HTTP/1.1. Six links of one message and 16 links instance-wide run at once; four messages are checked at a time and at most 1024 checks may be queued (excess requests return 503). Outcomes are `healthy` (2xx), `broken` (4xx except 401/403/407/429), `server_error` (5xx), `inconclusive` (401/403/407/429, other codes such as 999, or a refused non-public destination) and `failed` (no response: name resolution, connection, TLS, timeout, protocol or redirect failures). Each result stores the URL, outcome, final status code, final URL after redirects, redirect count, error kind and short message, and its completion time; the summary counts outcomes. At most one check runs per message: a concurrent request joins it. Results replace the previous check atomically when the run completes, a newer stored check is never overwritten by an older run, and previous results stay readable until then. Shutdown cancels running checks without touching stored results. Results belong to the physical message and disappear with it.

The HTML tab's existing footer strip carries link checking, and only when the message has links. Before a check it offers a quiet “Check links” action to every reader, then “Checking links…”; afterwards it shows a short summary such as “5 links · 3 problems”, led by a dot colored by the worst outcome (narrow screens drop the sandbox caption). Problems are broken links, server errors and failed checks; without any, the summary names the inconclusive or healthy links. Screen readers get every count. Dots are green for healthy, red for broken and server errors, and yellow for failed and inconclusive checks. The summary opens a compact popover: “Link check”, the check time (absolute on hover), one line per link (dot, URL, status code or failure label) ordered from most to least concerning, and at its foot “Check again” for every reader and “View details”, which opens the Links tab. The Links tab follows Headers with a link count and lists every link found in the message in message order, checked or not, with “Check links”/“Check again”; checked links show their verdict, response (`HTTP <code> — <reason>` or no response), explanation, redirect destination, raw error detail and check time. While a check runs, the client polls once per second and keeps showing the previous results. Hovering, or keyboard-focusing, a link that has a stored result shows a small non-interactive popover after 250 ms with the verdict, `HTTP <code> — <reason>`, a plain-language explanation, the redirect destination and “Checked <relative time> · <absolute time>”; links without results show nothing, link styles and email layout are untouched, and the popover never covers the link. Multi-selection offers “Check links” in the selection panel and the list's selection toolbar for every user (including otherwise read-only Viewers), sending batches of 256 and confirming that results appear when each message is opened.

Keyboard shortcuts use Command on a Mac and Control elsewhere, never both; `runtime/shortcuts.ts` holds the rule and the labels. In the mail page J/K, `/`, Escape and the shortcuts of search and sidebar work wherever the focus is, also inside the email, except in a field or with a dialog or menu open; the arrows move between messages from the list or with nothing focused; Select all and Delete need the list. In Electron the hidden native views of the email and of the link popover load with `focusOnNavigation: false`: otherwise each opened message would take the keys from the page. Search spans readable mail; ⌘K, Ctrl+K or `/` focuses it. It accepts canonical DSL, shortcuts, or text. Shortcuts: `from:`, `to:`, `cc:`, `subject:`, `has:attachment`, `after:YYYY-MM-DD`, `before:YYYY-MM-DD`; prefix `-` negates. They become canonical predicates (`from:x` matches `from.address` or `envelope.from.address`; dates use `received_at` bounds at local midnight); remaining words form one `content contains` literal. Quoted whole input is literal. Shortcuts are search-only; saved Views/scopes use DSL. Suggestions preview parsing/matches, Tab completes, arrows move, Enter opens/highlights or shows all, Escape closes then clears. Opening a result selects its receiving-address inbox or Inbox fallback.

The query editor, the shared library's `CodeEditor` (CodeMirror 6) with Sandpost's query language, serves Scopes, Smart Folders and Independent account smart folders. It shows line numbers, active line, validation/cursor status; highlights query words; completes grammar-valid fields/operators/boolean values/and/or, auto-closes quotes and `header[""]`, and supports Tab/Enter acceptance, Escape, and hover documentation. Server validation remains authoritative; errors underline the reported position, collection `!=` warns, and a collapsible reference lists fields/operators/examples. Smart Folders are named canonical-query Views: personal by default; Owners may share. Views never grant access.

Administration pages follow [ui-patterns.md](ui-patterns.md). `/admin/scopes` is a master-detail editor: the hierarchy tree (each node with its filter, assigned-user count and a `+` that starts a child scope; the editor header's menu also moves and deletes the scope) and a fixed-height editor with General (name, parent, description), Filter (inherited filters, filter, live newest-match preview), Users and Routing tabs, the tab kept in `?tab=`. General and Filter share one draft saved explicitly; Users lists assigned users, adds any user (including Owners) through a searchable picker and removes them, each change applying immediately; All-mail users are flagged because assignments have no effect for them. `/admin/smtp-access` has an Accesses tab and a read-only Server tab for the configuration-owned global listener address and status/AUTH, displays credentials, and supports copy username, rotate, enable/disable, confirmed delete. Clicking an access opens the single create/edit dialog: create asks name/optional username and authentication rules; afterwards name and username are fixed and only the TLS/mechanism rules change, with a warning when TLS-only access lacks a certificate. One-time credential dialog shows host/port/user/password with copy, warns rotation invalidates old credentials, and cannot close until “I have saved my credentials” is checked; plaintext leaves component state and is never stored in browser storage/toasts. Users can be created/edited (by clicking the row)/deleted; the user dialog has Account (name, email, password, role) and Mail access tabs. Choosing Scoped in the Mail access tab displays a searchable multiple-scope tree: parent branches expand or collapse, search matches scope titles while preserving and opening their ancestors, and existing memberships are preselected. Keyboard arrows navigate the hierarchy; Space/Enter toggles only the focused scope without cascading assignments to descendants. Scope changes are applied on Save; All keeps existing assignments for a later switch back to Scoped. Account-detail changes sign the edited user out; scope-only edits use the existing assignment endpoints and take effect without revoking sessions. Membership changes are saved before account details so editing the current Owner remains possible; failed membership saves retain successful changes for retry, and a partially created account is reused rather than recreated.

`/admin/smtp-outbound` has Outbounds and Deliveries tabs. Outbounds lists SMTP Outbounds with enable switches and recipient-policy summaries and creates and edits them in a dialog with Connection (name, enabled, host, port, security, TLS verification), Authentication, Sender and recipients (recipient allowlist, where empty delivers nowhere, and override/envelope From) and Advanced (timeouts, HELO, connections) tabs; a rejected save or test opens the first tab with a problem. It tests saved or unsaved connections and confirms deletion; Deliveries shows recent deliveries with attempt history and retry. The scope editor's Routing tab adds relay or forward actions using an existing outbound. Owners see a Delivery tab in the message viewer only when the message has deliveries. See [outbound.md](outbound.md).

`/imap` lists the caller's accounts with Mirror/Independent mode and supports create,
configure (clicking the row), password rotation, enable/disable and confirmed deletion. `/imap/<id>`
has General (name and non-destructive mode switching, saved together), Connection (setup values
and instructions) and Mailboxes (mailbox previews and account-local smart folder CRUD only in
Independent) tabs, in a dialog over the list; account actions are in the row's menu. Mirror shares primary organization; Independent
preserves local folders, read state and deletions. Mode transitions require client
reconnection; deleting a credential permanently removes its Independent state.
One-time credentials remain ephemeral. Notices explain disabled service, clear-text
password risk and manual self-signed certificate trust. Full behavior: [imap.md](imap.md).

Default Inbox is virtual with nil UUID; address inboxes are personal Views for normalized, complete recipient addresses on any domain. The creation form accepts the full email address (for example `payments+test@example.com`), without appending a domain. Addresses are trimmed and ASCII-lowercased; supported addresses use an ASCII dot-atom local part (1–64 characters) and domain labels (1–63 letters/digits with internal hyphens), up to 254 characters overall. Single-label development domains are allowed. Existing `@sandpost.local` inboxes remain valid. Creating an address inbox neither provisions SMTP delivery nor moves/copies mail; it filters current authorized mail by `envelope.to.address` and deleting the inbox preserves its messages. Search indexes normalized facts in Tantivy as a disposable candidate index; canonical verification and current SQL revision/authorization checks prevent stale hits from exposing changed mail. Short substrings/negative queries may scan broadly and indexing is eventual. See [query-language.md](query-language.md), [scope-engine.md](scope-engine.md), and [storage.md](storage.md) for those contracts. Read status is authoritative primary server state, shared with Mirror accounts; Independent read state stays local to its account. Inbox badge counts newest-first until 1,000 unviewed or end: exact through 999, then `999+`, hidden at zero; it updates on opens, events and deletions. Appearance follows system until changed, then persists per device; the Settings page (`/settings`, in the user menu; `⌘,` or `Ctrl+,` in the desktop app) offers light, dark or system, and the language. Roles: Owner full administration; Member operates on visible mail and manages personal Views, folders and IMAP accounts; Viewer only reads visible mail, metadata and attachments and cannot change flags, organization, credentials or configuration. Multiple Owners may coexist; storage transactions prevent deleting or demoting the last Owner. Existing Admin users migrate to Owners without changing their mail access, personal filter, or scope assignments, so the role migration does not expand visibility. All mail access reads all mail; Scoped reads assigned scopes and inherited filters, with personal filters further restricting; no assignments means no mail. These rules apply equally to Owners, Members, and Viewers. External delivery happens only through Owner-configured SMTP Outbounds and routing actions; IMAP reads captured mail through users' accounts.

## Verify

```sh
cargo fmt --all -- --check
cargo clippy --workspace --all-targets --locked -- -D warnings
cargo test --workspace --locked
cargo build --workspace --locked
cargo run --locked -p sandpost-test-runner -- smoke-test
yarn workspace @sandpost/frontend build
yarn workspace @sandpost/frontend lint
yarn workspace @sandpost/frontend test
yarn workspace @sandpost/vite-plugin-hot-file check
yarn workspace @sandpost/vite-plugin-hot-file test
yarn workspace @sandpost/website check
yarn workspace @sandpost/website test
yarn run website:build
yarn workspace @sandpost/website links
yarn workspace @sandpost/marketing check
yarn workspace @sandpost/marketing test
cargo test --locked -p sandpost --bin sandpost --test frontend_proxy_cli
yarn workspace @sandpost/desktop check
yarn workspace @sandpost/desktop test
yarn workspace @sandpost/desktop native:build
node scripts/native-smoke.cjs
yarn workspace @sandpost/desktop smoke
yarn workspace @sandpost/desktop smoke --dev
cargo build --workspace --locked
cargo run --locked -p sandpost-test-runner -- smoke-test --frontend apps/frontend/dist
```

`cargo test --workspace --locked` and `yarn workspace @sandpost/frontend test` run the suites. The `sandpost-test-runner` crate provides `sandpost-test-runner smoke-test`: it starts the binary with isolated configuration, ports and temporary data, sends SMTP, checks MIME, HTTP authorization/search/raw/SSE, then uses independent Rust wire clients for IMAP login, LIST/SELECT/FETCH/SEARCH/STORE/IDLE push/MOVE and verifies restart persistence, UIDVALIDITY, UIDs and flags. It also calls the MCP endpoint with an access token, before and after the restart. It also checks startup summaries, bind/storage failures, port zero and offline search maintenance. No Python interpreter is required. The default server executable is `sandpost` beside the runner; `--binary PATH` selects another build. `--frontend apps/frontend/dist` additionally checks embedded assets, deep SPA routes and API 404 boundaries against that directory; build the frontend and then rebuild Rust before running it. The flag supplies expected bytes for verification and does not configure the server. Run from a source checkout so migration filenames can be compared with the SQLite history.

The Rust smoke runner reports numbered phases to stderr with `[RUN ]`, `[PASS]` or `[FAIL]`, per-phase duration and total elapsed time. An error or assertion failure marks the active phase failed and preserves the original diagnostic. Colors require an interactive terminal, no `NO_COLOR`, and `TERM` other than `dumb`; redirected/CI output stays plain text with one line per status. Checks still run in a separate server process with temporary configuration/data and dedicated loopback ports; cleanup kills/reaps unfinished children and removes temporary files on failure too.

The desktop workspace is built by Vite with `vite-plugin-electron`. `apps/desktop/vite.config.ts` extends the shared `apps/frontend/vite.config.ts`, so the interface keeps living in `apps/frontend`, and adds `src/main` and `src/preload`, written to `dist-electron` as an ES module and a CommonJS preload. `yarn workspace @sandpost/desktop dev` compiles the debug addon, serves the interface on `127.0.0.1:1420` and opens Electron; a main-process change restarts Electron after Rust shuts down, a preload change reloads the window, and Rust changes need a new start. Electron is started without the plugin's default `--no-sandbox`, and web security stays on. `build` writes the interface to `apps/frontend/dist`, then compiles the release addon that embeds it, then runs electron-builder with `electron-builder.ts`; `build:dir` stops at the unpacked app. macOS produces a zip and a disk image whose window shows the app and a link to Applications, the size of `disk-image.png` with its `@2x` variant for Retina displays; Finder always lets the user resize that window. Windows produces a guided NSIS installer with a welcome page (`installer/windows.nsh`), a choice between the current user (default) and everyone, a changeable folder, and the interface's six languages. Files are named `sandpost-desktop-<version>-macos-<arch>` and `sandpost-desktop-<version>-windows-<arch>-setup`. Build on the target system and architecture, because the addon is compiled for the host. `vite build --mode development` uses the debug addon instead, as `smoke` does. `yarn turbo run check test --filter=@sandpost/desktop` caches both; the build is never cached, because it also depends on the Rust sources and the packaging machine.

The desktop workspace's `check` and `test` cover main/preload typing and IPC/security. Run `SANDPOST_DESKTOP_AUTH_SMOKE=1 yarn workspace @sandpost/desktop smoke` for the focused Electron login check: default Remember me, toggling the checkbox, persistent host cookies, explicit temporary login, and logout revocation. After building the native addon, `node scripts/native-smoke.cjs` exercises real SMTP, events, reads, Buffer fidelity, HTTP parity, cancellation, shutdown and restart. Electron smoke sends real MIME and checks notifications, list/detail/raw IPC, exact bytes, Vue UI, HTML isolation and blocked HTTP API. Production uses the local app protocol; dev permits Vite/HMR but blocks `/api`. For unpacked app use `yarn workspace @sandpost/desktop smoke --packaged <absolute executable path>` (macOS executable: `Sandpost.app/Contents/MacOS/Sandpost`).

`yarn workspace @sandpost/desktop smoke:preview` exercises inspection through SMTP, preload, Vue and Chromium; add `--dev` or `--packaged <absolute executable path>`. It checks real DOM/inline CSS, blocked script/Node/preload/storage, an email as tall as its content that scrolls with the panel, blocked links, a header that still drags the window over a scrolled message, an inspected email that opens where the panel was and scrolls with it to its end, exclusive DevTools target in one extra window, an inspector recalled and closed by its button, docked, resized, undocked without restarting, remembered after a reload and kept in sight with a zoomed interface, themed first frame, live/reopened light/dark theme, window close/reopen, stable normal/malformed HTML inspection, minimum size, and teardown on Plain text/unmount. Because MIME may provide HTML for text/plain, it explicitly selects the Plain text tab. It checks Elements selection, computed style, box model, minimize/restore. `SANDPOST_PREVIEW_CAPTURE=1` saves message panel, DevTools and email captures in the system temp directory. Frontend/desktop tests also cover browser fallback, lifecycle, theme/toggle races, clipping/geometry, IPC policy/zoom, destruction and cleanup.

Manual inspection: test normal and malformed styled/table HTML; Inspect, select via native picker, inspect Styles/Computed/box model and Console/Sources/Network. Resize/zoom/minimize/restore; close/reopen; change HTML while open; switch Plain text/Headers, routes and folders; open menus/dialogs and scroll to verify clipping/restoration. Repeat with scripts, handlers, remote images, forms, popups and navigation and confirm they stay blocked. Browser preview has no Inspect.

Local migration validation covered macOS ARM64 native debug/release, Vite dev, production assets and unsigned `.app`. The CLI is not built for Windows for now, and nothing is built for macOS on Intel. The release workflow builds the desktop installers ([versioning.md](versioning.md#release-mechanics)); no signing certificate or notarization is configured, so systems warn about downloaded builds. Without `CSC_LINK` or `CSC_NAME`, `electron-builder.ts` signs the macOS app locally (ad hoc): its signature is valid, but Gatekeeper still asks the user to allow it in System Settings. The Windows installer has only been compiled on macOS around placeholder contents: neither it nor the packaged Windows app has been run on Windows.

## Architecture and operational limits

- [Architecture and component boundaries](architecture.md); [storage contract and SQLite migrations](storage.md); [query grammar and semantics](query-language.md); [scope authorization and index synchronization](scope-engine.md); [IMAP behavior and limits](imap.md); [code style](code-style.md).
- Implemented: one global authenticated SMTP catcher and mail pool; manual and bulk server-side link checks with shared persisted results and SSRF-safe outbound requests; user-owned Personas with globally unique addresses, durable envelope-matched scheduling, PersonaScript (wait/open/click/if with query conditions), journaled restart-safe executions and SSRF-safe opens and clicks; Owner-managed SMTP Outbounds with encrypted credentials, scope relay/forward routing actions and durable, retried, per-recipient outbound delivery; canonical users/roles/mail access; hierarchical scopes; personal/shared Views; SQLite storage contract and backend; typed DSL; durable search outbox/disposable Tantivy generations; MIME normalization; HTTP/SSE; optional SPA; shared browser/mock/Electron clients and embedded runtimes; users' IMAP accounts with IMAP4rev1 IDLE, UIDPLUS, MOVE, UNSELECT, NAMESPACE, ID, CHILDREN, LITERAL-, SASL-IR, STARTTLS/implicit TLS, virtual mailboxes and persistent UID state; manual folder exposure and per-message placement.
- Limits: search sync is eventual (10 ms poll, 50 ms quiet, max five-second wait; shutdown drains); broad negative/short substring searches may scan widely. Outbound delivery is limited to configured smarthosts with AUTH PLAIN/LOGIN (no MX lookup, OAuth2, DKIM or DSN) and is at least once, never exactly once; durable SSE replay, disk-backed attachments, advanced mail-management features are absent. IMAP import through APPEND (only copies of already captured mail are accepted, then dropped), server Drafts/Sent, CONDSTORE/QRESYNC, LIST-EXTENDED and IMAP4rev2 are absent; IMAP SEARCH scans selected mailbox rather than Tantivy. Apple Mail/Thunderbird/Outlook lack automated GUI verification. SMTP TLS requires configured cert/key (no generation, upload or hot reload); without it SMTP AUTH is clear text. HTTP has no built-in TLS.
- SQLite uses one ordered script-name migration sequence with execution batches (no separate schema versions); startup validates the applied prefix and physical schema, then atomically applies missing scripts/history as one new batch. `sandpost migrate [up|status|rollback]` applies pending scripts, reports batches, or atomically reverses only the latest batch without first upgrading; mutating commands require the instance to be stopped. The 46-script pre-release baseline creates current tables directly, without historical ALTERs or data backfills; migration 0047 appends remembered sessions, 0048 promotes legacy admins, 0049–0050 add `message_link_checks` and `message_link_check_results`, 0051–0053 add `personas`, `persona_executions` and `persona_execution_actions`, 0054–0059 add `smtp_outbounds`, `scope_routing_actions`, `mail_routing_evaluations`, `outbound_deliveries`, `outbound_delivery_recipients` and `outbound_delivery_attempts`. Link checks require no per-user grant. Earlier development databases require explicit recreation. Down scripts remove data in reverted tables. After release, append future scripts with matching inverses. Validated name-only histories become batch 1; incompatible older pre-release formats remain unsupported and fail without clearing data. No active message-to-scope materialization; authorization composes mail access, assignments/inherited filters and personal filters. Mirror exposes every primary normal/smart folder; Independent initializes primary normal organization once and owns its own smart definitions. Smart results and global search include filed mail and exclude primary Trash. Reference-safe collection releases physical content only after all views release it.
- Search status/rebuild are administrator HTTP operations and offline CLI commands. HTTP rebuild allows SMTP ingestion; CLI status reads SQL without writer lock, CLI rebuild requires the installation lock. Index schema/checksum validation precedes recovery; indexing worker failure stops supervised listeners. In-flight work can finish with already-read facts; later requests re-read roles/policies. Credential-bound sessions are invalidated on password change, and administrators cannot grant authority they lack. SMTP listener settings come only from process configuration and require a restart to change; the interface exposes them read-only.
- Refresh waits for its captured committed index watermark, then rechecks visibility/session before IDs; SSE `ready` also waits. SMTP acknowledgement depends on SQL commit and direct reads remain immediately available. Shutdown releases index locks even if handles survive; closed writers reject mutations/wake waits. Temporary coordinators fence rebuild against outbox pruning and retry or fail under sustained acknowledgement churn.
- Only Owners can edit accounts, change roles or manage memberships. Owners can promote Members/Viewers and demote Owners, subject to transactional last-Owner protection.
