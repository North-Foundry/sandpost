---
title: Limits and status
description: Supported platforms, fixed limits and features that Sandpost does not have.
---

# Limits and status

This page lists where Sandpost runs, its limits and what it does not do. It describes release `%VERSION%`.

## Platforms

| Platform | Command line | Desktop app | Container |
| --- | --- | --- | --- |
| macOS, Apple Silicon | Yes | Yes | Yes, `linux/arm64` |
| macOS, Intel | No | No | Yes, `linux/amd64` |
| Windows x64 | No | Yes | Yes, `linux/amd64` |
| Linux x86-64 | Yes | No | Yes, `linux/amd64` |
| Linux arm64 | No | No | Yes, `linux/arm64` |

See [Download](/#download) for the files.

The macOS and Windows files are not signed with a certificate, so the system may warn you when you open them. The Linux program is built and tested on Ubuntu 26.04. It may not start on systems with an older glibc.

## Mail

| Area | Limit |
| --- | --- |
| Message size | 10 MiB |
| Recipients | 100 per message |
| SMTP connections | 32 at the same time, 15 minutes each |
| Failed SMTP sign-ins | 3 per connection |
| SMTP timeouts | 5 minutes for a read or write, 30 seconds for the TLS handshake |
| IMAP connections | 64 at the same time by default, configurable from 1 to 10000 |
| Failed IMAP sign-ins | 3 per connection |
| Idle IMAP connection | 30 minutes |

## Accounts and organization

| Area | Limit |
| --- | --- |
| Passwords | 12 to 1024 bytes |
| Sessions without "remember me" | 24 hours, 128 at the same time |
| Scope depth | 2 by default, which means three levels; configurable |
| Manual folders | 100 per user. Folders that a mail client creates with IMAP can go over this limit. |
| IMAP accounts | 25 per user |
| Folders of an Independent IMAP account | You can add smart folders until the account has 100 folders. Its normal folders count too. |
| [Access tokens](../guides/mcp.md) for MCP | 25 per user |

## Search and lists

| Area | Limit |
| --- | --- |
| Messages in one list or search page | 100 |
| Messages in one bulk action | 256 |
| Query | 16 KiB, 4096 tokens, 64 levels of nesting |

## Link checks and HTML compatibility {#link-checks}

| Area | Limit |
| --- | --- |
| Links | 200 per message, 2048 bytes per URL |
| Time and redirects | 25 seconds and 10 redirects per link |
| Links checked at the same time | 6 per message, 16 in total |
| Messages checked at the same time | 4, with up to 1024 waiting |
| HTML compatibility | 4 MiB of HTML |

## Personas

| Area | Limit |
| --- | --- |
| Personas | 50 per user |
| Script | 16 KiB, 256 statements, 16 nested blocks |
| One `wait` | 10 minutes by default |
| One run | 30 minutes by default; waits can use three quarters of it |
| Images | 32 per `open` |
| Request | 20 seconds, 10 redirects, 1 MiB of response |
| Running at the same time | 64 runs and 8 requests by default |
| Waiting runs | 1000 per Persona |
| History | The newest 500 finished runs per Persona |

## Logs

| Area | Limit |
| --- | --- |
| Log files | 14 days and 200 MB by default, [configurable](../configuration/reference.md#logging) |

## Relay and forwarding

| Area | Limit |
| --- | --- |
| Allowed recipient patterns | 100 per outbound |
| Forward recipients | 50 per action |
| Attempts | 8 by default |
| Deliveries at the same time | 4 by default |
| History | The newest 10,000 finished deliveries, 50 attempts each |

## Good to know

- **Search needs a moment.** New mail is normally searchable within milliseconds. Under constant traffic it can take about five seconds.
- **Some searches are slow.** Very short text and broad `not` conditions may have to read many messages.
- **A resent message is stored twice.** If your application sends a message again after a lost connection, Sandpost keeps both.
- **Attachments are in the database.** They are part of the original message, not separate files.
- **Settings need a restart.** This includes new TLS certificates.
- **One process per data directory.** Sandpost cannot run as a cluster.

## What Sandpost does not do

| Feature | Notes |
| --- | --- |
| HTTPS | Use a [reverse proxy](../operations/deployment.md#put-https-in-front). |
| Create or renew certificates | Provide PEM files and restart. |
| Email invitations and password reset | An Owner creates users and sets new passwords. |
| Delivery without setup | Nothing is delivered unless an Owner sets up [relay or forwarding](../guides/relay-and-forwarding.md). |
| Search by attachment name | The query language knows only the number of attachments. |
| Upload mail with IMAP | Mail clients cannot save drafts or mail from other accounts in Sandpost. Copies of mail that Sandpost already captured are accepted but not kept. |
| `--help` and `--version` | The command line does not have these options. |

## Standards

Sandpost supports the parts of SMTP, MIME and IMAP that a mail catcher needs. It does not claim full support for every RFC.

- **SMTP:** `SIZE`, `PIPELINING`, `8BITMIME`, `ENHANCEDSTATUSCODES`, `STARTTLS`, implicit TLS, and `AUTH` with `PLAIN` and `LOGIN`. Not supported: `SMTPUTF8`, `CHUNKING`, `DSN` and client certificates.
- **IMAP:** IMAP4rev1 with `IDLE`, `UIDPLUS`, `MOVE`, `UNSELECT`, `NAMESPACE`, `ID`, `CHILDREN`, `LITERAL-` and `SASL-IR`. `APPEND` accepts only copies of captured mail and does not keep them. Not supported: `CONDSTORE`, `QRESYNC`, `LIST-EXTENDED` and IMAP4rev2.

The details are in the coverage files for [SMTP](https://github.com/North-Foundry/sandpost/blob/v%VERSION%/crates/sandpost-smtp/RFC-COVERAGE.md), [MIME](https://github.com/North-Foundry/sandpost/blob/v%VERSION%/crates/sandpost-mime/RFC-COVERAGE.md) and [IMAP](https://github.com/North-Foundry/sandpost/blob/v%VERSION%/crates/sandpost-imap/RFC-COVERAGE.md).
