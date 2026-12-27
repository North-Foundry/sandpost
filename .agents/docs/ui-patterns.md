# UI interaction patterns

These rules keep the Vue interface (browser and Electron) consistent. Apply them
to every new screen and when reworking an existing one; do not introduce a
competing pattern for a single feature.

## Components and theme

Components come from the shared library `@north-foundry/web-ui`, imported by component
(`@north-foundry/web-ui/button`). Do not copy or restyle one of its components locally.

- `components/BusyDialog.vue` and `components/SelectField.vue` adapt the library's dialog and
  select to the app: translated labels, blocked closing while busy, focus on the first field, and
  options with an empty value. A `SelectField` without a `class` is as wide as its widest option, up to a
  limit, so that neither the field nor its list changes size with the choice.
- Text in a language of its own, such as queries and PersonaScript, is edited in the library's
  `CodeEditor`. The app passes only its language, completions and problems, as CodeMirror extensions;
  the frame, the colours (`--syntax-*`, `text-syntax-*`) and the tooltips are the library's. Tab moves
  to the next field; only the script editor sets `indent-with-tab`, where Control M frees it.
- `src/style.css` imports the library and adds only what is Sandpost's own, such as the delay of
  placeholders and the window's drag regions: never a rule that restyles the library.
- Fonts come from the library, which bundles those of every theme: the app declares and downloads
  none.
- The themes come from the library's catalog, `@north-foundry/web-ui/themes`: names, accents, which
  schemes each has and how to load its stylesheet. The app only makes its own list of
  them with `defineThemes` in `useTheme.ts`, `sandpost` first, which it shows until another is picked. It holds none of their colours;
  the settings draw them with the library's `data-theme-sample` and `data-accent-sample`.
- `composables/useTheme.ts` owns the appearance saved on the device and is the only writer of what
  the library reads from `<html>`: the class `paper` or `dark`, `data-theme` and `data-accent`. The
  Settings page (`/settings`, in the user menu; `⌘,` or `Ctrl+,` from the desktop app's native menu) changes it at
  once: mode, then theme, then its accent only when the theme has any. The user menu offers the mode
  alone, in its Appearance submenu, hidden for themes with a single look.
- `composables/useZoom.ts` owns the size of the interface, saved on the device and offered only by the
  desktop app, since browsers have their own zoom. The settings offer 70% to 150% in steps of
  10 with the library's `NumberField`, joined. `sandpost:window:zoom` applies it and centres the macOS window controls;
  `--interface-zoom` lets the stylesheet keep room for them, since the system does not scale them.
- Themes may fill the accent with a solid colour, so pair `bg-accent` with `on-accent`, and use
  `bg-muted` for tints. A menu trigger in the sidebar keeps its own `data-slot`, otherwise themes draw
  it as a push button. Check new screens in Sandpost, North Foundry, New York and one Windows theme.
- The library comes from npm. `.yarnrc.yml` exempts `@north-foundry/*` from Yarn's one-day age gate, so
  a new release can be installed at once; other packages keep the gate.
- To see library changes at once while developing, set `SANDPOST_UI_LIBRARY` in
  `apps/frontend/.env.local` to a `web-ui` checkout, relative to `apps/frontend`. The development
  server then reads its sources through `liveLibrary.ts`. Builds and tests always use the package,
  so publish a library version before relying on its changes.
- Page titles and the name Sandpost have `font-redaction`, which changes the face only in the Sandpost
  theme. A mark of the current item reads `var(--current-mark, var(--primary))`: gold there, the
  primary colour in the others. Text on a `bg-destructive` ground, such as the swipe action
  of a message, is `text-destructive-foreground`, never white: some themes have a pale red at night.
- Text sizes follow the library's typography rules, `docs/typography.md` in `@north-foundry/web-ui`. The app
  uses five steps only: `text-micro` for notes and counts, `text-caption` for dense text, `text-control` for the
  interface and whenever in doubt, `text-heading` for the titles of pages, dialogs and messages, and
  `text-title` for the welcome and the spam score. Exceptions should be none: never a size by hand
  (`text-[11px]`, `font-size: 13px`), nor Tailwind's own `text-xs` to `text-9xl`, nor the steps for websites. Use
  the closest step, or change the weight or the colour; if nothing fits, change the scale in the library.
  `src/fontSizes.test.ts` checks it; the emails of the mocks are content and stay out.
- Text to read made of plain HTML, such as instructions or rendered Markdown, goes in the library's
  `Typeset`, `compact` inside the interface: its elements then need no size or spacing of their own.
  Never around the preview of an email, which is shown as it was sent.
- Use `font-mono`, `font-sans` and `rounded`, which follow the theme, and prefer `shadow-float` and the
  `h-control*` / `size-control*` scale to fixed values. For smaller buttons use the library's sizes,
  such as `xs` and `icon-xs`.

The previous palette is recorded in [sandpost-palette.md](sandpost-palette.md).

## Choosing the surface

Pick the editing surface from the shape of the entity, not from the feature. Entities listed in a table
are edited in a dialog, so every table behaves alike:

| Surface | Use for | Examples |
|---|---|---|
| **Detail view** (master-detail, tabs in the URL) | entities browsed as a tree or beside their list, with sub-collections or relationships | Scopes |
| **Dialog** (`BusyDialog`) | creating or editing an entity listed in a table or menu, with tabs when it has several concerns or a small collection; one-shot results such as issued credentials | users, SMTP accesses, SMTP Outbounds, IMAP accounts, access tokens, routing actions, Personas, folders |
| **Sheet** (side panel) | read-only inspection of something related, without leaving the current context | delivery details, Persona activity |
| **Confirmation dialog** (`BusyDialog`) | destructive or irreversible actions | delete, empty, regenerate a password |

An entity has exactly **one** create/edit dialog. Do not split its settings across
several dialogs (for example a separate "settings" dialog next to "edit"). A short
creation dialog may ask only for what the entity needs to exist, as for IMAP accounts.

A sheet that opens an entry of its list slides to it: the list leaves to the left and "Back", at the top
of the entry, brings it back from there, with its scroll position and the focus on the entry. The entry's
main action goes in the footer.

A collection inside a dialog is edited in its own tab: the item's form takes the place
of the list, and the footer changes to "Back" and the item's save button until it closes.
Do not open a second editing dialog on top; only confirmations and one-shot results may
stack. Say in the tab that its changes apply immediately and Cancel does not undo them.

The welcome dialog of the desktop app is the only wizard: one question per view of a `ViewStack`, answered
with `ChoiceCard`, saved together at the end. The `ViewStack` stands in a `DialogBody`, which animates the
dialog's height between views; without it the height jumps. Do not use steps to edit an entity.

Optional help beside a form, such as the setup instructions of an IMAP account or the query and
PersonaScript references, stays closed in the library's `Collapsible`, with its own trigger: a chevron
and a fixed title, not a button. It opens in the flow of the dialog or page and scrolls with it: no
frame and no scroll area of its own.

## Sidebar groups

Pages about the same subject share one sidebar entry, `SidebarNavGroup.vue`, as SMTP does for Inbound
(credentials for applications that send to Sandpost) and Outbound (servers used to relay and forward):

- The entry only opens and closes; it is not a page. It starts open when one of its pages is on screen and
  opens when one is reached from elsewhere. Rows are the library's `SidebarMenuSub` inside `Collapsible`.
- On the icon rail, where the library hides nested rows, it opens a `DropdownMenu` with the same pages.
- Closed, it takes the current-page mark and the problem marks of its pages.
- The desktop Go menu has the same groups as submenus.

## Page layout

Every page reached from the sidebar or the user menu, except mail, has the same frame, so moving
between them never shifts the content:

- The page's root fills the shell and scrolls (`h-full overflow-y-auto`; administration pages get it
  from `AdminLayout`). Inside, one column: `mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6`. The
  column must not be the root itself: in the shell's flex column it would shrink to its content.
- First the title and one description; the page's main action sits beside them, aligned to the top.
- Then problems and notices, then at most one plain note (`text-sm text-muted-foreground`), such as
  the server address, then the content.

The header of the message list has the same three lines in every folder, since its column is narrow:

1. icon, name and, at the end, the folder's actions as icon buttons, Refresh last;
2. what the list contains: address, query, search or description. An address wraps, before its `@`
   first, and is never cut; queries and searches may be, with the whole text in their `title`;
3. the message count and the All/Unread filter, replaced by the commands for the selected messages.

## Tabs

Group settings by concern so each screen shows as few fields as possible.

- Use tabs when a screen mixes distinct concerns or contains a collection.
  Dialogs and forms with two or three fields stay untabbed.
- At most five tabs, short noun labels, each with an icon. Tabs holding a
  collection show its count as a badge.
- The library moves tabs that do not fit to another row. Above a message, in Mail and on the public
  page of a link, `overflow="scroll"` on the `TabsList` keeps them on one row that scrolls sideways.
- The **first tab is enough to create** the entity; other tabs have sensible
  defaults. Collection tabs that need a saved entity are disabled, with a hint,
  until it exists.
- **In dialogs** the tab bar and the footer (Cancel/Save) stay in place while the open tab scrolls
  between them, and the footer saves every form tab. `Tabs` takes the class `contents` and holds, in
  order, the `TabsList`, a `DialogBody` with the panels and the messages about the whole form, and the
  `DialogFooter`; never put the `TabsList` inside the `DialogBody`. Dialogs without tabs put their fields in `DialogBody`,
  which scrolls between a fixed header and footer. The dialog is as tall as the
  open tab, up to the library's limit, and the library animates the change, at once
  with reduced motion. Do not give a dialog a fixed height of its own, nor a `size`
  unless its content needs one: the default is 40rem wide, and confirmations are `sm`, as wide as the library's alert dialog (32rem). A confirmation that also lists what it affects, such as deleting a shared folder, takes the default. A tab containing an invalid field shows a red dot; submitting an invalid form switches to the first tab with an error.
- **In detail views** the active tab is kept in the URL (`?tab=…`, omitted for
  the first tab). On large screens the view has a fixed height: the tab bar stays
  in place and only the tab panel scrolls, so switching tabs never changes the
  layout. Below the `lg` breakpoint the page scrolls normally.
- **On list pages**, related read-only information (server status, delivery
  history) goes into page-level tabs after the list's own tab, kept in `?tab=`,
  instead of cards stacked above or below the list.
- Panels that must stay mounted to compute state (for example a query editor's
  validity) use `force-mount` with `data-[state=inactive]:hidden`.

## Saving

- **Forms** save explicitly (Save/Discard or Cancel/Save) and warn before an
  unsaved draft is lost by leaving the entity. Switching tabs never loses a draft.
  A form tab with unsaved changes shows a dot; when the user is on another tab the
  footer stays visible and says where the unsaved changes are.
- **Collections** (assigned users, routing actions, folders of an account) apply
  each addition, removal or toggle immediately.
- Never mix both semantics in one panel; put them on separate tabs.
- Long lists of selectable items use a searchable picker that adds to a list of
  current members, not a checkbox per possible item. Small hierarchical choices
  inside a dialog (the scope tree of a user) may use checkboxes.

## Loading

- Placeholders are the library's `Skeleton`, sized like what will stand there. `src/style.css` shows
  them only after `--loading-delay` (200 ms), so a page that loads quickly does not flash; do not add
  a timer of your own.
- A task with steps, such as installing a spam engine, stays in the frame it was started from: the
  action keeps its place, the steps open below in a `Collapsible` with one bar for all of them, each
  step stays on screen long enough to be read (`useInstallationSteps.ts`), and the result remains.
  A status line that changes in place uses `FadeSwap.vue`; do not insert and remove alerts for it.
- A button disabled only until its page has loaded takes the class `loading-disabled`, which dims it
  after the same delay.

## Actions on an object

Each object (table row, tree node, sidebar folder, Persona, routing action) has
**one action list**, defined once and rendered everywhere the object appears:
the row's `⋯` menu, the detail view header's `⋯` menu and, where planned, its
right-click menu.

- **Clicking the row** performs the primary action (open or edit). It is not
  repeated as a separate icon button on the row.
- The `⋯` menu holds the other actions. Destructive actions come last, after a
  separator, with the `destructive` variant.
- A state switch (enabled/disabled) may stay visible on the row.
- Name the action alone, "Edit" and "Delete", without the object or an ellipsis:
  the menu already belongs to the object. Other items that ask for further input
  or a confirmation end with `…` ("Regenerate password…"); items that act
  immediately or only show something do not ("Disable", "Activity").
  Shared labels live in the `common.*` catalog (`common.editMenu`,
  `common.deleteMenu`).
- Deleting from a detail view is in the header's `⋯` menu; there is no separate
  "danger zone" card or footer delete button.
- Right-click is planned (not implemented) as an accelerator that opens the same
  list; it must never be the only way to reach an action.

## Dragging

- Dragging is a shortcut for the mouse: every drop also has a command in a menu or toolbar. Touch and
  pen keep scrolling and swiping.
- `Draggable` from the shared UI library wraps what is dragged; its `Droppable` marks where it can land
  and says what the element stands for. The draggable decides which destinations it accepts and what a
  drop does.
- A replica follows the pointer, with a count when it carries several objects. Only a destination that
  accepts it is highlighted (`data-drop-over`). Released elsewhere, or with Escape, the replica returns
  to its source and then fades out; with reduced motion it disappears at once.
- Messages can be dropped on Inbox, Trash and manual folders, except the one already open. Address
  inboxes, smart folders and Personas only filter mail, so they refuse them.
- In the desktop app links cannot be dragged, unless they set `draggable="true"`: they only carry an
  internal address.

## Resizing panes

- Side-by-side panes use the library's `Resizable`, without its grip: the line lights up under the
  pointer like the edge of the sidebar, and moves with a drag or the arrow keys, Home and End.
- Every pane has a smallest width, so none can close. In mail (`MailPanes.vue`) the list keeps 304 px and
  the message 55% of the space the two share, so it is always the wider one; that also limits the list.
- The width is saved on the device as the user chose it. A smaller window narrows the pane only while
  it lasts. Below the `lg` breakpoint one pane shows at a time and there is no line.
- In the desktop app the native preview hides during the drag, as it does under dialogs: it would take
  the pointer from the line.

## Selecting text

In the desktop app only fields and copyable values can be selected; the browser keeps its usual
selection. `style.css` turns selection off under `data-runtime="electron"`. Mark a value with
`select-text`: the message's subject, sender, recipients, dates, plain text, header values and link
addresses have it. Put the class on the value alone, never on its label, so a selection dragged
across several rows copies no labels. The HTML preview is a document of its own and stays selectable.

## Creating

- List pages: a primary button at the top right, repeated in the empty state.
- Sidebar sections: the group's `+` action.
- Children in a tree: a `+` on hover and a "New child…" item in the node's menu.

## Status

| Area | Status |
|---|---|
| Scopes | conforms: master-detail with General/Filter/Users/Routing tabs, fixed height, shared node/header menu, searchable user picker, routing rows open on click |
| Users | conforms: row click edits; `⋯` menu; dialog with Account and Mail access tabs |
| SMTP Inbound | conforms: Accesses/Server page tabs; one create/edit dialog; row click edits |
| SMTP Outbound | conforms: Outbounds/Deliveries page tabs; dialog with Connection, Authentication, Sender and recipients, Advanced tabs |
| Spam engines | conforms: list with an in-place switch; row click opens a page with Package/Rules tabs, whose changes apply immediately; `⋯` menu with Remove |
| IMAP accounts | conforms: row click edits; `⋯` menu; dialog with General/Connection/Mailboxes tabs, opened by the address `/imap/:id`; Independent Smart Folders are edited inside the Mailboxes tab |
| Access tokens | conforms: tokens cannot be edited, so rows have no primary action; `⋯` menu with Delete; create dialog, then the secret shown once with the client command |
| Personas | conforms: dialog with General and Script tabs; activity stays a sheet |
| Settings | conforms: preferences of the device, applied immediately, without a Save button |
| Mail folders | partial: Inbox and Trash sidebar menus hold their bulk actions and every folder menu uses the shared labels, but the list header still shows its own quick actions (Empty Trash, Persona Activity/Edit) instead of the folder's full `⋯` list |

Planned, not implemented: right-click menus (they need a context-menu component),
and a single folder-action host so the sidebar and the message list header render
the same folder menu from one definition.
