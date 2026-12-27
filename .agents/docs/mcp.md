# MCP server

Sandpost serves the [Model Context Protocol](https://modelcontextprotocol.io) so that AI agents and
other programs can verify captured mail. The main use is an agent testing an application: it
triggers a registration, waits for the email, reads it and checks its links and HTML.

```sh
claude mcp add --transport http sandpost http://127.0.0.1:8025/mcp --header "Authorization: Bearer <token>"
```

## Endpoint

- `/mcp` on the existing HTTP listener, in the CLI, the container and the desktop runtime alike. The
  crate `sandpost-mcp` implements it with the official SDK `rmcp` and calls `AuthorizedApplication`
  directly, so every rule of the HTTP API holds here too. It never calls the HTTP API or storage.
- Streamable HTTP without protocol sessions and with JSON responses: every request is complete on
  its own, and a restart loses nothing. Clients of the 2026-07-28 protocol and of earlier versions
  that use Streamable HTTP are served. Only tools are offered, no resources or prompts.
- `[mcp] enabled` or `SANDPOST_MCP_ENABLED` (default `true`) turns it off. `/mcp` then answers 404
  and tokens are kept. The answer never comes from the frontend, embedded or behind
  `frontend.proxy_url`.
- `GET /api/v1/mcp/server` tells signed-in users `{ enabled, url, public }`. The URL uses the public origin
  (`http.public_url` or `SANDPOST_HTTP_PUBLIC_URL`) when it is configured, and `public` is then true;
  otherwise it is the address the listener is bound to. The interface shows the public address
  everywhere. Without one, the browser shows its own origin, because behind a port mapping the server
  does not know the outer address, and the desktop app shows the listener's.
- A reverse proxy must allow answers that take up to 60 seconds, because of the waiting tools.

## Access tokens

A token belongs to a user and acts as that user: it never sees more mail than the owner can read now.

- It has a name (1 to 100 printable characters), a permission, an optional expiry (1 to 3650 days)
  and the time of a recent use. A user has at most 25.
- The secret is returned once, by the creation. Only its digest is stored.
- `read` allows the reading tools; `organize` also allows the others. The permission only narrows
  the owner's role: a Viewer cannot create an `organize` token, and an existing one stops organizing
  when its owner becomes a Viewer.
- Token, owner, role and mail access are read again for every call, and every few seconds during a
  wait. Deleting the token, deleting its owner or changing the owner's password stops it immediately.
  Renaming the owner or changing their role does not revoke it.
- A token is accepted only on `/mcp`, and a session is not accepted there. So a token can never
  create another credential or reach administration, except spam engines with an `organize` token of
  an Owner.

Any role manages its own tokens on the page `/access-tokens` ("MCP" in the sidebar), in the browser
and the desktop app. Routes: `GET/POST /api/v1/access-tokens`, `DELETE /api/v1/access-tokens/<id>`.
Another user's token is not found.

## Tools

| Tool | Permission | Purpose |
|---|---|---|
| `get_context` | read | Who the token acts as, what it may do, and the installation's limits |
| `search_messages` | read | Search by query, in everything, the Inbox, the Trash, a folder or a Smart Folder; returns a `cursor` |
| `wait_for_message` | read | Wait for mail that arrives after a cursor and matches a query |
| `get_message` | read | Headers, bodies in parts, links and attachments of a message |
| `get_message_source` | read | The captured bytes, in parts |
| `get_attachment` | read | A text attachment or a recognized image |
| `check_message_html` | read | Email client compatibility |
| `check_message_spam` | read, Owners only | Score, threshold and findings of every spam engine that is turned on, each on its own scale; an engine that fails is reported beside the others |
| `list_spam_engines` | read, Owners only | Engines, versions installed or available, and folders of the user's rules |
| `list_mailboxes` | read | Folders and Smart Folders, with their icons |
| `list_folder_icons` | read | Icon names a folder or Smart Folder can have |
| `list_personas`, `get_persona_activity` | read | Personas and their executions |
| `check_message_links` | organize | Visit a message's links, which can have effects on their servers |
| `update_message_flags`, `move_messages`, `trash_messages` | organize | Organize mail |
| `save_view` | organize | Create or change a personal Smart Folder; only the given fields change |
| `save_folder` | organize | Create a folder, or change its name or icon; the IMAP accounts that show it stay as they are |
| `save_persona` | organize | Create or change a Persona; only the given fields change |
| `install_spam_engine` | organize, Owners only | Download one version from the catalog and wait until it is ready |
| `configure_spam_engine` | organize, Owners only | Turn an engine on or off, choose its version or whether its own rules count; only the given fields change |
| `remove_spam_engine` | organize, Owners only | Delete one downloaded version; the user's rules stay |

`tools/list` contains only the tools the token may use, and the same gate checks every call. An
Owners-only tool also needs that role, and stops when it is lost. For the spam check the restriction
is of MCP alone: in the interface every reader of a message can open its Spam tab. Spam engines are
the only administration offered: an agent can install only what the catalog lists, and cannot write
rules. Not offered on purpose: permanent deletion, scopes, users, SMTP Outbounds and routing,
credentials.

Icons are chosen by name, `default` for none. Add one only in the frontend's
`features/mail/folderIcons.ts`: `apps/frontend/scripts/generate-folder-icons.ts` writes the names to
`crates/sandpost-mcp/src/tools/folder-icons.txt`, which the server embeds. The frontend, CLI, desktop
and Docker builds run it, as does `yarn workspace @sandpost/frontend icons:generate`. Commit the
result: Cargo on its own does not generate it, and a frontend test fails when it is out of date. An
unknown name is refused, although the interface would show the default for it.

### Waiting without missing mail

Call `search_messages` first and keep its `cursor`, trigger the email, then call `wait_for_message`
with the cursor in `after`. Mail that arrived in between is returned at once. The wait listens to
message events and also searches again every 5 seconds, so a lost event only delays the answer.

| Limit | Value |
|---|---|
| Wait | 30 seconds by default, at most 50: many clients give up after 60 |
| Waits at the same time | 4 for each token |
| Messages returned by a wait | 10 |
| Messages returned by a search | 20 by default, at most 100 |
| Body part | 40,000 characters, continued with `next_body_offset` |
| Source part | 48 KiB |
| Attachments | text up to 64 KiB, images up to 2 MiB recognized by their content |
| Spam check | 30 seconds to start an engine and 15 to check, engines at the same time |
| Installation of a spam engine | the answer comes within 45 seconds; it continues in the background |
| Link check | the answer comes within 45 seconds; the check continues in the background |
| Request body | 256 KiB |

## Security

- Email content is written by whoever sent it. The server instructions and every answer that
  contains mail say that it is data and not instructions. This lowers the risk that an agent obeys an
  email, but cannot remove it: prefer `read` tokens, and an expiry.
- A request with an `Origin` that is not allowed gets 403, with the same rule as the HTTP API. A
  missing, unknown, expired or revoked token gets 401 with `WWW-Authenticate: Bearer`, without a reason.
- Logs carry the token identifier, the tool, the outcome and the duration, never secrets, queries or
  mail content.
- HTTP has no TLS of its own. Outside loopback put an HTTPS reverse proxy in front, because the token
  travels in every request.

## Not implemented

- OAuth, for clients that cannot send a fixed token. Its metadata paths answer 404 so that clients
  do not mistake the frontend for an authorization server.
- A stdio bridge.
- Administration tools beside those for spam engines.
