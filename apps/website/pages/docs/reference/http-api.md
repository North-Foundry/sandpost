---
title: HTTP API
description: The routes of the Sandpost HTTP API, with their role, request fields and response.
---

# HTTP API

The web interface uses this API, and you can use it too. For example, use it in scripts and tests to check that your application sent an email.

::: warning The API can change
Sandpost is a prerelease, and the API has no version of its own. Use a fixed Sandpost version in your scripts.
:::

## Quick example

Sign in, then find the newest message with a given subject:

```bash
SANDPOST_URL=http://127.0.0.1:8025

TOKEN=$(curl --silent "${SANDPOST_URL}/api/v1/login" \
  --header 'content-type: application/json' \
  --data '{"email":"owner@example.test","password":"use-a-long-unique-password"}' \
  | python3 -c 'import json, sys; print(json.load(sys.stdin)["token"])')

curl --silent --get "${SANDPOST_URL}/api/v1/search" \
  --header "authorization: Bearer ${TOKEN}" \
  --data-urlencode 'q=subject contains "Welcome"' \
  --data-urlencode 'limit=1'
```

## Conventions

- All paths start with `/api/v1`. This page leaves this part out.
- Send and receive JSON. Add `content-type: application/json` when you send a body.
- Most field names use `snake_case`. A few requests use `camelCase`: setup, login, folders, and moving or copying messages. Write the names as shown here.
- Times are Unix seconds in UTC.
- A `?` after a field name means that the field is optional.

### Roles

After each route, the role in brackets says who can use it:

- **Public:** no sign-in needed.
- **Member:** Owners and Members only.
- **Owner:** Owners only.
- **No role shown:** every signed-in user, including Viewers.

A role never gives access to more mail. You always get only the messages you can read. See [Users and roles](../guides/users-and-roles.md).

### Pages

Lists of messages, runs and deliveries start with the newest item. `limit` is the page size: 50 by default, from 1 to 100. To get the next page, send the `seq` of the last item as `before`.

```bash
curl --silent "${SANDPOST_URL}/api/v1/messages?limit=50&before=42" \
  --header "authorization: Bearer ${TOKEN}"
```

### Errors

Most errors have a body such as `{"error":"limit must be between 1 and 100"}`. Malformed JSON, ids and parameters can return plain text instead.

- `400`: A value is not valid, or the JSON is malformed. The text says what is wrong.
- `401`: `authentication_required`: the token is missing or expired. `authentication_failed`: wrong email, password or setup key.
- `403`: `forbidden`: your role does not allow this. `same_origin_required`: see [Cookies](#cookies).
- `404`: `item not found`: it does not exist, or you cannot see it. An unknown path has an empty body.
- `409`: The change conflicts with existing data, such as an address already in use.
- `415`: The `content-type: application/json` header is missing. The body is plain text.
- `422`: The JSON has a missing or wrong field. The body is plain text.
- `500`: The server could not complete the operation. Its log has the details.
- `503`: The server is not ready, or setup is not complete.

## Status and setup

- `GET /health` (Public): Check that the database and the search index are ready.
- `GET /instance` (Public): Returns `{ initialized, setupKeyRequired }`.
- `POST /setup/authorize` (Public): Exchange `{ setupKey }` for a temporary `{ authorization }`.
- `POST /setup` (Public): Create the first Owner from `{ setupKey, name, email, password }`. Returns `201`.

`setupKey` is the setup key or the `authorization` value. In `POST /setup`, 0.6.0-beta.3 and earlier call it `bootstrapSecret`. [First-run setup](../first-run.md#set-up-with-the-api) shows a full example.

## Authentication

- `POST /login` (Public): Sign in with `{ email, password, rememberMe? }`. Returns `{ token, user }`.
- `GET /session`: Returns the current user: `id`, `name`, `email`, `role`.
- `POST /logout`: End the session. Returns `204`.

Send the token in each request as `authorization: Bearer <token>`.

A normal session ends after 24 hours or when the server restarts. With `"rememberMe": true`, the session survives restarts and lasts until you sign out or your account changes. The default is `false`.

### Cookies

Login also sets a cookie, which the web interface uses. If a request has only the cookie and changes something, it must also have an `Origin` header of the same site. In scripts, use the bearer token instead.

The cookie of a remembered session lasts 400 days. `GET /session` renews it.

## Messages

- `GET /messages`: List messages. Parameters: `limit`, `before`, `view_id`, `inbox_id`, `q`.
- `GET /messages/<id>`: Read one message.
- `GET /messages/<id>/raw`: Download the original message as `.eml`.
- `GET /messages/<id>/attachments/<index>`: Download one attachment. The first has index `0`.
- `DELETE /messages/<id>` (Member): Delete one message for you. Returns `204`.
- `DELETE /messages` (Member): Delete all messages you can read, for you, including those in folders and in the Trash. Returns `{ deleted }`.

Without `q`, `view_id` or `inbox_id`, `GET /messages` lists the Inbox, without the messages you moved to folders. With `q` alone, it searches all the mail you can read, except the Trash. `q` is a [query](../guides/query-language.md).

::: warning
Deleting is permanent and does not use the Trash. Other users keep their view of the message.
:::

Each item in a list has `seq`, `id`, `subject`, `from`, `to`, `envelope_to`, `preview`, `seen`, `flags`, `received_at`, `size` and `attachment_count`.

One message has this form:

```json
{
  "id": "9ba4824d-f803-4091-bbbe-0cf887bcf54c",
  "facts": {
    "envelope_from": { "address": "app@example.test", "domain": "example.test" },
    "envelope_to": [{ "address": "alice@example.test", "domain": "example.test" }],
    "from": [{ "address": "app@example.test", "domain": "example.test" }],
    "to": [{ "address": "alice@example.test", "domain": "example.test" }],
    "cc": [],
    "subject": "Welcome",
    "text": "Hello Alice",
    "html": "<p>Hello Alice</p>",
    "message_id": null,
    "received_at": 1790000000,
    "size": 529,
    "attachment_count": 0,
    "headers": { "subject": ["Welcome"] }
  },
  "attachments": [],
  "inline_attachments": {},
  "html_generated": false
}
```

The `envelope_` fields are the addresses that the application gave to the SMTP server. The others come from the message headers. `html_generated` is `true` when the message has no HTML part of its own. Each attachment has `filename`, `content_type`, `size` and `content_hash`.

```bash
curl --silent --output message.eml \
  "${SANDPOST_URL}/api/v1/messages/<id>/raw" \
  --header "authorization: Bearer ${TOKEN}"
```

### Change several messages

These routes accept up to 256 message ids in `identifiers`. The changes apply only to you.

- `POST /messages/seen` (Member): send `{ identifiers, seen }`. Returns `{ changed }`.
- `POST /messages/flags` (Member): send `{ identifiers, operation, flags }`. Returns `{ changed }`.
- `POST /messages/placement` (Member): send `{ identifiers, folderIdentifier }`. Returns `{ moved }`.
- `POST /messages/copy` (Member): send `{ identifiers, folderIdentifier? }`. Returns `{ copied }`.
- `POST /messages/trash` (Member): send `{ identifiers }`. Returns `{ trashed }`.

- `operation` is `add`, `remove` or `replace`.
- `flags` can contain `seen`, `answered`, `flagged`, `draft` and `keywords`, which is a list.
- A `folderIdentifier` of `null` means the Inbox. Use `placement` to take messages out of the Trash.

```bash
curl --silent "${SANDPOST_URL}/api/v1/messages/flags" \
  --header "authorization: Bearer ${TOKEN}" \
  --header 'content-type: application/json' \
  --data '{"identifiers":["<id>"],"operation":"add","flags":{"flagged":true}}'
```

## Link checks

- `GET /messages/<id>/link-check`: Read the stored results. This never starts a check.
- `POST /messages/<id>/link-check`: Start a check, or join the one that is running. Returns `202`.
- `POST /messages/link-check`: Start checks for `{ identifiers }`, from 1 to 256. Returns `202` with `{ started, already_running, skipped }`.

Start a check, then read the results until `running` is `false`:

```bash
curl --silent --request POST "${SANDPOST_URL}/api/v1/messages/<id>/link-check" \
  --header "authorization: Bearer ${TOKEN}"

curl --silent "${SANDPOST_URL}/api/v1/messages/<id>/link-check" \
  --header "authorization: Bearer ${TOKEN}"
```

The results contain:

- `running`, `started_at` and `checked_at`. `checked_at` is `null` before the first check.
- `urls`: the links that were found, up to 200. `omitted_links`: how many were over the limit.
- `summary`: `total`, `healthy`, `broken`, `server_error`, `failed` and `inconclusive`.
- `links`: for each link, `url`, `outcome`, `status_code`, `status_text`, `final_url`, `redirects`, `error_kind`, `error_message` and `checked_at`.

The [Link checks](../guides/link-checks.md) guide explains the outcomes.

## HTML compatibility

- `GET /messages/<id>/html-check`: Compare the message's HTML with the support data of email clients.

The main fields are:

- `html_present`: whether the message has HTML to check.
- `clients`: the clients in the data. `main` is `true` for the main ones.
- `summary`: the number of `clients`, and how many are `identical`, `with_differences`, `with_problems` and `untested`.
- `weighted`: the percentages `supported`, `partial` and `unsupported`.
- `features`: each feature the message uses, with examples and the support of each client.

`summary` and `weighted` cover all clients. The web interface shows the main clients first, so its numbers can differ. See [HTML compatibility](../guides/html-compatibility.md).

## Spam checks

- `GET /messages/<id>/spam-check`: List the engines that can check the message.
- `GET /messages/<id>/spam-check/<engine>`: Check it with one engine.
- `GET /spam/engines` (Owner): List the engines and their versions.

See the [Spam checks](../guides/spam-checks.md) guide. Owners install engines in the web interface.

## Public links

- `POST /messages/<id>/share` (Member): Create a public link, or return the one that exists.
- `GET /message-shares`: List your public links. Owners get everyone's.
- `DELETE /message-shares/<id>`: Revoke a link. Returns `204`.
- `GET /shared/<token>` (Public): Read a shared message.

## Search

- `GET /search`: Search with a query in `q`. Also accepts `limit`, `before` and `view_id`.
- `POST /query/validate`: Check `{ query }` without running it. Returns `{ valid, error }`.
- `GET /search/status` (Owner): Returns `{ latest_sequence, indexed_sequence, pending_operations }`.
- `POST /search/rebuild` (Owner): Rebuild the search index. The server keeps capturing mail.

`q` is always a [query](../guides/query-language.md). Shortcuts such as `from:` work only in the web interface.

## Live events

- `GET /events`: Receive server-sent events when mail arrives or changes.

A `message` event has `{ id, seq }`. After `ready` and `resync`, load your lists again, because you may have missed events.

```bash
curl --silent --no-buffer "${SANDPOST_URL}/api/v1/events" \
  --header "authorization: Bearer ${TOKEN}"
```

## Folders and Trash

These are the manual folders of the current user. Another user's folder returns `404`.

- `GET /folders`: List your folders.
- `POST /folders` (Member): Create a folder from `{ name, icon? }`. Returns `201`.
- `PUT /folders/<id>` (Member): Replace a folder. Same body.
- `DELETE /folders/<id>` (Member): Delete a folder. Messages that are not also in another folder or the Inbox go to the Trash. Returns `204`.
- `GET /folders/<id>/messages`: List its messages. Accepts `limit`, `before` and `q`.
- `GET /trash/messages`: List your Trash. Accepts `limit`, `before` and `q`.
- `DELETE /trash` (Member): Empty your Trash for good. Returns `{ deleted }`.

Every IMAP account in Mirror mode shows these folders.

## Smart Folders

The API calls a Smart Folder a view.

- `GET /views`: List your views and the shared ones.
- `POST /views` (Member): Create a view.
- `PUT /views/<id>` (Member): Replace a view. The id in the body must be the same as in the path.
- `DELETE /views/<id>` (Member): Delete a view. Returns `204`.

The body is `{ identifier, owner_identifier, name, icon?, filter }`. You choose the `identifier`, which must be a UUID. `owner_identifier` is your user id, or `null` for a view shared with everyone. Only Owners can create, change or delete shared views.

## Address inboxes

- `GET /inboxes`: List address inboxes, starting with the default Inbox.
- `POST /inboxes` (Member): Create one from `{ name, address }`. Returns `409` if the address already has one.

## Personas

- `GET /personas`: List your Personas. Owners can add `?owner=all` to list all of them.
- `POST /personas` (Member): Create one from `{ name, address, icon?, script, enabled? }`. Returns `201`.
- `POST /personas/validate`: Check `{ script }` without saving it.
- `GET /personas/<id>`: Read a Persona.
- `PUT /personas/<id>` (Member): Replace your own Persona. Same body as creation.
- `PUT /personas/<id>/enabled` (Member): Turn it on or off with `{ enabled }`.
- `DELETE /personas/<id>` (Member): Delete it. Its mail is kept.
- `GET /personas/<id>/messages`: List its mail. Accepts `limit`, `before` and `q`.
- `GET /personas/<id>/executions`: List its runs. Accepts `limit` and `before`.
- `GET /personas/<id>/executions/<execution>`: Read one run, with every step in `actions`.

Members work with their own Personas. Owners can also read, enable, disable and delete those of other users.

- Creating a Persona returns `409` when another one uses the address.
- `validate` returns `{ valid, error, statements, longest_wait_milliseconds }`. The error has `message`, `position`, `line` and `column`.
- `address_access` tells whether the owner can read mail for the address: `confirmed`, `per_message` or `denied`.
- The `status` of a run is `pending`, `running`, `completed`, `failed` or `cancelled`.

See the [Personas](../guides/personas.md) guide for the script language.

## IMAP accounts

You can use only your own IMAP accounts. Those of other users return `404`.

- `GET /imap/server`: Returns `{ enabled, host, port, security, listen_address }`.
- `GET /imap/accounts`: List your accounts.
- `POST /imap/accounts` (Member): Create one from `{ name, username?, mode? }`. Returns `201` with `{ account, password, server }`.
- `GET /imap/accounts/<id>`: Read an account.
- `PUT /imap/accounts/<id>` (Member): Change `{ name?, enabled?, mode? }`.
- `DELETE /imap/accounts/<id>` (Member): Delete an account.
- `POST /imap/accounts/<id>/password` (Member): Create a new password.
- `POST /imap/accounts/<id>/folders` (Member): Add a smart folder from `{ name, filter }`. Returns `201`.
- `PUT /imap/accounts/<id>/folders/<folder>` (Member): Replace a smart folder. Same body.
- `DELETE /imap/accounts/<id>/folders/<folder>` (Member): Delete a smart folder.

`mode` is `mirror` (the default) or `independent`. `security` is `none`, `start_tls_optional`, `start_tls_required` or `implicit`. A smart folder that you add to a Mirror account appears in all your Mirror accounts. The password is returned only once. See [IMAP accounts](../guides/imap-accounts.md).

## Users

- `GET /users` (Owner): List users.
- `POST /users` (Owner): Create one from `{ name, email, password, role, mail_access?, personal_filter? }`. Returns `201`.
- `PUT /users/<id>` (Owner): Change `{ name?, password?, role?, mail_access?, personal_filter? }`.
- `DELETE /users/<id>` (Owner): Delete a user. Returns `204`.

- `role` is `owner`, `member` or `viewer`.
- `mail_access` is `all` or `scoped`. The default is `scoped`.
- You cannot change the email address of a user, or delete or demote the last Owner.
- Changing a user ends their sessions.

## Scopes

- `GET /scopes`: List scopes. Members and Viewers get only the ones assigned to them.
- `POST /scopes` (Owner): Create a scope.
- `PUT /scopes/<id>` (Owner): Replace a scope. The id in the body must be the same as in the path.
- `DELETE /scopes/<id>` (Owner): Delete a scope. Returns `409` if it has child scopes.
- `POST /scopes/preview` (Owner): Show the newest mail that `{ parent?, filter, limit? }` would match. Here `limit` is 20 by default.
- `GET /scopes/<id>/assignments` (Owner): List the ids of the assigned users.
- `PUT /scopes/<id>/assignments/<user>` (Owner): Assign a user. Returns `204`.
- `DELETE /scopes/<id>/assignments/<user>` (Owner): Remove a user. Returns `204`.

The body of a scope is `{ id, parent, name, description, filter, position, policy_version }`. You choose the `id`, which must be a UUID. `parent` is `null` for a top-level scope. The server sets `policy_version` itself, so you can send `0`. See [Scopes](../guides/scopes.md).

```bash
curl --silent "${SANDPOST_URL}/api/v1/scopes" \
  --header "authorization: Bearer ${TOKEN}" \
  --header 'content-type: application/json' \
  --data '{
    "id": "11111111-1111-4111-8111-111111111111",
    "parent": null,
    "name": "Shop",
    "description": "",
    "filter": "from.domain == \"shop.test\"",
    "position": 0,
    "policy_version": 0
  }'
```

## SMTP access

- `GET /smtp/server` (Owner): Show the address, state, authentication and encryption of the SMTP server.
- `GET /smtp/accesses` (Owner): List SMTP accesses.
- `POST /smtp/accesses` (Owner): Create one from `{ name, username?, requires_encryption?, allowed_mechanisms? }`. Returns `201` with `{ access, password, server }`.
- `PUT /smtp/accesses/<id>` (Owner): Change `{ enabled?, requires_encryption?, allowed_mechanisms? }`.
- `DELETE /smtp/accesses/<id>` (Owner): Delete an access. Returns `204`.
- `POST /smtp/accesses/<id>/password` (Owner): Create a new password.

`allowed_mechanisms` can contain `plain` and `login`. The default is both. The password is returned only once. See [SMTP access credentials](../guides/smtp-access.md).

## SMTP outbound and routing

These routes set up [relay and forwarding](../guides/relay-and-forwarding.md).

- `GET /outbound/policy` (Owner): Returns `{ allow_internal_addresses, maximum_attempts, retry_delay_seconds, credentials_available }`.
- `GET /smtp/outbounds` (Owner): List outbounds.
- `POST /smtp/outbounds` (Owner): Create an outbound. Returns `201`.
- `POST /smtp/outbounds/test` (Owner): Test settings without saving them. Same body as creation. Add `id` to use the stored password of that outbound.
- `GET /smtp/outbounds/<id>` (Owner): Read an outbound.
- `PUT /smtp/outbounds/<id>` (Owner): Replace an outbound.
- `DELETE /smtp/outbounds/<id>` (Owner): Delete an outbound. Returns `409` while a routing action uses it.
- `PUT /smtp/outbounds/<id>/enabled` (Owner): Turn it on or off with `{ enabled }`.
- `POST /smtp/outbounds/<id>/test` (Owner): Test a saved outbound.
- `GET /scopes/<id>/routing-actions` (Owner): List the actions of a scope.
- `POST /scopes/<id>/routing-actions` (Owner): Add an action. Returns `201`.
- `PUT /routing-actions/<id>` (Owner): Replace an action.
- `DELETE /routing-actions/<id>` (Owner): Delete an action.
- `GET /outbound/deliveries` (Owner): List deliveries. Accepts `status`, `limit` and `before`.
- `GET /outbound/deliveries/<id>` (Owner): Read a delivery, with its `attempts`.
- `POST /outbound/deliveries/<id>/retry` (Owner): Try a failed delivery again. Returns `409` for other states.
- `GET /messages/<id>/deliveries` (Owner): List the deliveries of a message.

An outbound has these fields:

- `name`, `host`, `port`: the connection.
- `security`: `none`, `starttls` or `tls`.
- `auth_type`: `none`, `plain` or `login`.
- `username`, `password`: needed for `plain` and `login`. The password is never returned; `password_configured` tells whether there is one.
- `enabled`: send `true` to turn it on. A new outbound is off by default.
- `allowed_recipients`: list of patterns. An empty list allows nobody.
- `override_from`, `envelope_from`: optional sender addresses.
- `tls_verify`: whether to check the certificate.
- `connect_timeout`, `smtp_timeout`: optional, in seconds.
- `max_connections`, `helo_name`: optional.

A test returns `success`, `address`, `encrypted`, `authenticated`, `extensions`, `duration_milliseconds` and `error`. It returns status `200` even when the connection fails, so read `success`.

A routing action is `{ smtp_outbound_id, action_type, forward_recipients?, enabled? }`. `action_type` is `relay` or `forward`. `enabled` is `true` by default.

The `status` of a delivery is `pending`, `processing`, `retrying`, `delivered` or `failed`. Each item in `recipients` has its own `status` and `error`.

```bash
curl --silent "${SANDPOST_URL}/api/v1/smtp/outbounds" \
  --header "authorization: Bearer ${TOKEN}" \
  --header 'content-type: application/json' \
  --data '{
    "name": "Staging relay",
    "host": "smtp.example.test",
    "port": 587,
    "security": "starttls",
    "auth_type": "plain",
    "username": "sandpost",
    "password": "<password>",
    "allowed_recipients": ["you@example.test"],
    "enabled": true
  }'
```

## Access tokens and MCP

- `GET /mcp/server`: Returns `{ enabled, url, public }` for the MCP server. `public` is `true` when `url` is the configured public address.
- `GET /access-tokens`: List your access tokens.
- `POST /access-tokens`: Create one from `{ name, permission?, expires_in_days? }`. Returns `201` with `{ access_token, secret }`.
- `DELETE /access-tokens/<id>`: Delete a token. Returns `204`.

`permission` is `read` (the default) or `organize`. Viewers can create only `read` tokens. `expires_in_days` is from 1 to 3650. Without it, the token does not expire. The `secret` is returned only once.

Access tokens work only with the MCP server at `/mcp`, which is outside `/api/v1`. They do not work with the HTTP API, and the token from `/login` does not work with `/mcp`. See [MCP server](../guides/mcp.md).
