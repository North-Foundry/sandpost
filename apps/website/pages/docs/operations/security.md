---
title: Security
description: What Sandpost protects by default, what you must protect yourself, and how to harden a shared instance.
---

# Security

Development mail often contains password reset links, test data and internal addresses, so protect Sandpost as you protect the systems that send mail to it.

## Checklist for a shared instance

- Put [HTTPS](./deployment.md#put-https-in-front) in front of the web interface and set `public_url`.
- Use [certificates](../configuration/smtp.md#tls) for SMTP and IMAP.
- Open only the ports you need, and only to the networks that need them.
- Create one [SMTP access](../guides/smtp-access.md) for each application. Require TLS when you can.
- Give people the lowest role that works, and **Scoped** mail access when they do not need all mail.
- Keep the number of Owners small. Owners manage users and can set up [delivery to real addresses](#mail-that-leaves-sandpost).
- Keep the three `allow_internal_addresses` settings off. See [below](#requests-that-sandpost-makes).
- Run the container as it is, with a read-only root filesystem, or run the program as its own system user.
- Protect backups. They contain every message and the [key for stored passwords](../configuration/storage.md#backups).

## Safe defaults

- HTTP, SMTP and IMAP listen on `127.0.0.1`. Other computers cannot connect until you change this. The container image listens on every interface inside the container, so what you publish decides who can connect.
- On any other address, SMTP needs a sign-in.
- On any other address, IMAP without a certificate works in clear text, and Sandpost logs a warning. Set `SANDPOST_IMAP_TLS=required` to refuse to start without one.
- To create the first account, you need the one-time setup key that Sandpost prints when it starts. Limit who can read this output until the first Owner exists.
- No mail is delivered.

## Encryption of connections

Without TLS, passwords and mail travel in clear text.

- **HTTP** has no TLS of its own. Use a [reverse proxy](./deployment.md#put-https-in-front).
- **SMTP** and **IMAP** support STARTTLS and implicit TLS, with your certificate. See [SMTP](../configuration/smtp.md#tls) and [IMAP](../configuration/imap.md#tls).

## Mail that leaves Sandpost

Captured mail stays in Sandpost unless an Owner sets up both of these:

- an SMTP Outbound, which is a connection to a real mail server;
- a relay or forward action on a scope.

Each SMTP Outbound has a list of allowed recipients. An empty list allows nobody. Use patterns such as `*@example.test` to make sure that mail cannot reach your customers. See [Relay and forwarding](../guides/relay-and-forwarding.md).

## Requests that Sandpost makes

In normal use, Sandpost connects to other servers only for these features:

- **[Link checks](../guides/link-checks.md):** when a user starts a check.
- **[Personas](../guides/personas.md):** when an email arrives for a Persona and its script loads images or opens links.
- **[SMTP outbounds](../guides/relay-and-forwarding.md):** when an Owner tests a connection, or a scope relays or forwards a message.
- **[Spam engines](../guides/spam-checks.md):** at startup, Sandpost reads the list of engines from GitHub. You can [turn this off](../configuration/reference.md#spam-check).

By default, the first three cannot contact private or local addresses, also after a redirect. Each has a setting `allow_internal_addresses` that removes this protection. Turn it on only on an instance where you trust every user and every sender of mail.

## Passwords and keys

- Passwords of users, SMTP accesses and IMAP accounts are stored only as Argon2id hashes. Nobody can read them back.
- Passwords of SMTP outbounds are encrypted. The key is in the file `outbound-secret.key`, outside the database. Someone who has both can read them.
- To end all [sessions](../configuration/http.md#sessions) of a person, save a new password for them.

## Who can read mail

- A role decides what a user can manage. [Mail access and scopes](../guides/scopes.md) decide which messages they can read. An Owner with **Scoped** access does not see all mail.
- Owners and Members can share an email with a public link. Anyone with the link can read the whole email without an account, until the link is revoked or its owner can no longer read that email. The **Shared** page lists the links, and Owners see everyone's.
- A change to a role or scope works from the next request.

## Captured HTML

HTML mail is shown in an isolated frame. Scripts, remote images, forms and popups are blocked. The HTML itself is not cleaned, so the frame is what protects you.

Links in the preview do not open. Only links to another place in the same email work.

Attachments and original messages are always sent as downloads. Sandpost does not scan them for viruses.

## Access tokens for MCP {#access-tokens}

Users can create access tokens for AI agents. A token works only on the [MCP endpoint](../guides/mcp.md) and never reads more mail than its user can. A new password for the user makes all their tokens invalid.

Prefer tokens that can only read, and set an expiry date. An email can contain text that tries to give orders to an agent.

## Report a vulnerability

Do not open a public issue for a security problem. The project has no dedicated security address yet. Contact the maintainers privately through the [North Foundry organization on GitHub](https://github.com/North-Foundry), and describe how to reproduce the problem.
