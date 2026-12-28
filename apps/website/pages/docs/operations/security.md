---
title: Security
description: What Sandpost protects by default, what you must protect yourself, and how to harden a shared instance.
---

# Security

This page explains how Sandpost protects captured mail and what you should do on a shared instance. Development mail often contains password reset links, test data and internal addresses, so protect Sandpost as you protect the systems that send mail to it.

## Checklist for a shared instance

- Put [HTTPS](./deployment.md#put-https-in-front) in front of the web interface and set `public_url`.
- Use [certificates](../configuration/smtp.md#tls) for SMTP and IMAP.
- Open only the ports you need, and only to the networks that need them.
- Create one [SMTP access](../guides/smtp-access.md) for each application. Turn on **TLS only** when you can.
- Give people the lowest role that works, and **Scoped** mail access when they do not need all mail.
- Keep the number of Owners small. Owners manage users and can set up [delivery to real addresses](#mail-that-leaves-sandpost).
- Keep the three `allow_internal_addresses` settings off. See [below](#requests-that-sandpost-makes).
- Run the container as it is, with a read-only root filesystem, or run the program as its own system user.
- Protect backups. They contain every message and the [key for stored passwords](../configuration/storage.md#backups).

## Safe defaults

- HTTP, SMTP and IMAP listen on `127.0.0.1`. Other computers cannot connect until you change this. The container image listens on every interface inside the container, so what you publish decides who can connect.
- On any other address, SMTP needs a sign-in.
- On any other address, IMAP needs a certificate.
- To create the first account, you need the one-time setup key that Sandpost prints when it starts. Limit who can read this output until the first Owner exists.
- No mail is delivered.

## Encryption of connections

| Listener | TLS | Without TLS |
| --- | --- | --- |
| HTTP | Only with a [reverse proxy](./deployment.md#put-https-in-front) | Passwords and session tokens travel in clear text |
| SMTP | STARTTLS or implicit TLS | SMTP passwords and mail travel in clear text |
| IMAP | STARTTLS or implicit TLS | IMAP passwords and mail travel in clear text. Allowed only on loopback, or with `tls = "off"` |

## Mail that leaves Sandpost

Captured mail stays in Sandpost unless an Owner sets up both of these:

- an SMTP Outbound, which is a connection to a real mail server;
- a relay or forward action on a scope.

Each SMTP Outbound has a list of allowed recipients. An empty list allows nobody. Use patterns such as `*@example.test` to make sure that mail cannot reach your customers. See [Relay and forwarding](../guides/relay-and-forwarding.md).

## Requests that Sandpost makes

In normal use, Sandpost connects to other servers only for these features:

| Feature | When | Setting for internal addresses |
| --- | --- | --- |
| [Link checks](../guides/link-checks.md) | A user starts a check on a message they can read | `link_check.allow_internal_addresses` |
| [Personas](../guides/personas.md) | A message matches a Persona and its script loads images or opens links | `personas.allow_internal_addresses` |
| [SMTP Outbounds](../guides/relay-and-forwarding.md) | An Owner tests a connection, or a scope relays or forwards a message | `outbound.allow_internal_addresses` |
| Spam engines | At startup, Sandpost reads the list of engines from GitHub. An Owner's click downloads one | None. [Turn the list off](../configuration/reference.md#spam-check) with `spam_check.catalog_updates` |

By default, the first three features cannot contact loopback, private, link-local or other non-public addresses. This includes the metadata services of cloud providers. The rule also applies after a redirect and to names that resolve to such an address.

If you turn on one of these settings, users of that feature can make Sandpost contact servers in your internal network. Do this only on an instance where you trust every user.

Link checks and Personas do not send cookies or passwords. Remember that opening a link can have an effect, such as confirming an account.

## Passwords and keys

- Passwords of users, SMTP accesses and IMAP accounts are stored only as Argon2id hashes. Nobody can read them back.
- Sandpost creates the passwords of SMTP accesses and IMAP accounts and shows them once. If you lose one, generate a new one. The old one stops working at once.
- User passwords must have 12 to 1024 bytes.
- Passwords of SMTP Outbounds must be sent to the other server, so they are encrypted and not hashed. The key is in the file `outbound-secret.key`, outside the database. Someone who has both can read them.

## Sessions

- A session without **Remember me** ends after 24 hours or when Sandpost restarts.
- A session with **Remember me** survives a restart. It ends when the user signs out or when an Owner saves a change to the account.
- The browser keeps the session in a cookie that page scripts cannot read. With an `https://` [`public_url`](../configuration/http.md#public-url), the cookie is sent only over HTTPS.
- Changes that use this cookie must come from a page of Sandpost itself.

To end all sessions of a person, save a new password for them.

## Who can read mail

- A role decides what a user can manage. [Mail access and scopes](../guides/scopes.md) decide which messages they can read. An Owner with **Scoped** access does not see all mail.
- Owners and Members can share an email with a public link. Anyone with the link can read the whole email without an account, until the link is revoked or its owner can no longer read that email. The **Shared** page lists the links, and Owners see everyone's.
- Sandpost checks access for every list, search, message, attachment, live update and IMAP command. A change to a role or scope works from the next request.
- Smart Folders and IMAP accounts never give access to more mail.
- Everyone who can read a message can see the results of its link checks.

## Captured HTML

HTML mail is shown in an isolated frame. Scripts, remote images, forms and popups are blocked. The HTML itself is not cleaned, so the frame is what protects you.

In the desktop app, links in the preview do not open. In a browser, a link that you select can open inside the frame, so the other website receives a request from your browser.

Attachments and original messages are always sent as downloads. Sandpost does not scan them for viruses.

## Access tokens for MCP {#access-tokens}

Users can create access tokens for AI agents. A token works only on the [MCP endpoint](../guides/mcp.md) and never reads more mail than its user can. A new password for the user makes all their tokens invalid.

Captured mail can contain text that tries to give orders to an agent. Prefer tokens that can only read, and set an expiry date.

## Report a vulnerability

Do not open a public issue for a security problem. The project has no dedicated security address yet. Contact the maintainers privately through the [North Foundry organization on GitHub](https://github.com/North-Foundry), and describe how to reproduce the problem.
