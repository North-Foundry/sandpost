---
title: Introduction
description: What Sandpost is, what you can do with it and how its parts work together.
---

# Introduction

Sandpost catches the email that your applications send during development. Your applications send mail to its SMTP server, Sandpost stores every message, and you read it in a web interface, in the desktop app or in your own mail client. Nothing is delivered to real recipients unless an Owner sets it up.

To try it now, go to the [Quick start](./quick-start.md).

## Why use it

Applications send sign-up confirmations, password resets, invoices and notifications. During development and on staging servers, that mail must not reach real people. You still need to see exactly what was sent.

Sandpost works for one developer on one computer, and for a team that shares one server:

- **One place for everyone.** Every application, staging server and pipeline can send to the same instance.
- **The right mail for the right people.** Roles decide what each person can do. Scopes decide which messages they can read.
- **Your own mail client.** Open captured mail in Apple Mail, Thunderbird or another IMAP client to see how it looks there.
- **Nothing else to run.** Sandpost needs no external database, queue or cache.

## What you can do

| Task | What Sandpost offers |
| --- | --- |
| Capture mail | An SMTP server with optional or required sign-in and TLS |
| Read mail | HTML preview, plain text, headers, attachments, `.eml` download and live updates |
| Find and organize mail | [Address inboxes, Smart Folders, folders and search](./guides/views-and-search.md), with a [query language](./guides/query-language.md) |
| Check HTML | [HTML compatibility](./guides/html-compatibility.md) shows which HTML and CSS each email client supports |
| Check links | [Link checks](./guides/link-checks.md) find broken links in a message |
| Check for spam | [Spam checks](./guides/spam-checks.md) show how SpamAssassin and Rspamd score a message, and which rules it triggers. |
| Simulate recipients | [Personas](./guides/personas.md) are virtual recipients that open emails and click links by themselves |
| Share with a team | [Users and roles](./guides/users-and-roles.md) and [scopes](./guides/scopes.md) |
| Use a mail client | Personal [IMAP accounts](./guides/imap-accounts.md) |
| Deliver selected mail | [Relay and forwarding](./guides/relay-and-forwarding.md) through an external SMTP server |
| Automate tests | An [HTTP API](./reference/http-api.md) |

[Limits and status](./reference/limits.md) lists the fixed limits and what is not implemented.

### Read mail from an AI agent

Sandpost includes an MCP server. MCP (Model Context Protocol) lets AI agents use external tools. With it, an agent can search, read and organize captured mail. See [MCP](./guides/mcp.md).

## How it works

Sandpost is one program with three servers:

| Server | Default address | Purpose |
| --- | --- | --- |
| SMTP | `127.0.0.1:1025` | Receives mail from your applications |
| HTTP | `127.0.0.1:8025` | Serves the web interface and the HTTP API |
| IMAP | `127.0.0.1:1143` | Serves captured mail to mail clients |

`127.0.0.1` means that only programs on the same computer can connect. The container image uses [different defaults](./install/docker.md#image-defaults).

Sandpost saves each message in an SQLite database before it tells the sender that the message was accepted. It then adds the message to a search index. Sandpost can rebuild that index from the database at any time.

Each time you open a message, search or download an attachment, Sandpost checks that you may read it.

```mermaid Mail is saved in SQLite. The web interface, the API and mail clients show only the messages that the user may read.
flowchart TB
  senders["Your applications"]
  smtp["SMTP<br/>port 1025"]
  sqlite[("SQLite database")]
  access["Access check"]
  web["Web interface and API<br/>port 8025"]
  clients["Mail clients (IMAP)<br/>port 1143"]
  senders --> smtp
  smtp --> sqlite
  sqlite --> access
  access --> web
  access --> clients
  class sqlite accent
```

## Key terms

- **Role.** Each user is an Owner, a Member or a Viewer. Owners manage the instance. Members work with the mail they can see. Viewers read it. See [Users and roles](./guides/users-and-roles.md).
- **Mail access.** A user with *All* mail access can read every message. A user with *Scoped* access can read only the mail of their [scopes](./guides/scopes.md).
- **Scope.** A filter that selects messages, for example all mail for one project. You assign users to it.
- **View.** An address inbox or a Smart Folder. It organizes mail, but never gives access to more mail. See [Inboxes, folders and search](./guides/views-and-search.md).
- **SMTP access.** A username and password that an application uses to send mail to Sandpost. It does not decide who can read that mail. See [SMTP access credentials](./guides/smtp-access.md).
- **IMAP account.** A personal username and password for a mail client. See [IMAP accounts](./guides/imap-accounts.md).

## Ways to run Sandpost

| Option | Systems |
| --- | --- |
| [Desktop app](./install/desktop.md) | macOS on Apple silicon, Windows x64 |
| [Command-line program](./install/binary.md) | macOS on Apple silicon, Linux x86-64 |
| [Container](./install/docker.md) | Linux containers on x86-64 and ARM64 |

Use the desktop app on your own computer. Use the container or the command-line program for a server that a team shares.

Sandpost is a prerelease. Features and settings can change between versions, so keep a backup and read the release notes before you upgrade. See [Download](/#download) for the current files.

## Next steps

- [Quick start](./quick-start.md): run Sandpost and capture a first message.
- [Configuration overview](./configuration/index.md): change addresses, ports and other settings.
- [Deployment](./operations/deployment.md): run a shared instance for a team.
