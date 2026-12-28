---
title: SMTP listener
description: Configure the Sandpost SMTP address, authentication and TLS.
---

# SMTP listener

This page shows you how to configure the server that receives mail from your applications. There is one SMTP server for the whole instance. You can see its settings in the web interface, but you can change them only in the [configuration](./index.md).

These settings are about mail that comes in. To send captured mail to a real server, see [Relay and forwarding](../guides/relay-and-forwarding.md).

## Address

```toml
[smtp]
bind_address = "127.0.0.1"
port = 1025
```

| TOML field | Environment variable | Default |
| --- | --- | --- |
| `smtp.bind_address` | `SANDPOST_SMTP_BIND_ADDRESS` | `127.0.0.1` |
| `smtp.port` | `SANDPOST_SMTP_PORT` | `1025` |

With the default address, only programs on the same computer can send mail. Use `0.0.0.0` to accept connections on every IPv4 interface.

Ports below 1024 often need extra privileges. With Docker, you can publish such a port without them, for example `--publish 587:1025`.

## Authentication policy

```toml
[smtp]
auth = "auto"
```

The environment variable is `SANDPOST_SMTP_AUTH`.

| Value | Who must sign in |
| --- | --- |
| `auto` (default) | Nobody when the address is loopback, such as `127.0.0.1`. Everybody on any other address |
| `required` | Everybody, also on loopback |
| `optional` | Nobody, on any address |

Applications sign in with an [SMTP access](../guides/smtp-access.md), which is a username and password that an Owner creates. Sandpost supports `AUTH PLAIN` and `AUTH LOGIN`.

::: warning
With `optional`, anyone who can reach the port can send mail to your instance.
:::

## TLS

TLS encrypts the connection. Sandpost does not create certificates, so you must provide two PEM files: the certificate chain and its private key.

```toml
[smtp]
tls = "auto"
tls_mode = "starttls"
tls_certificate = "certs/smtp-chain.pem"
tls_private_key = "certs/smtp-key.pem"
```

| TOML field | Environment variable | Values | Default |
| --- | --- | --- | --- |
| `smtp.tls` | `SANDPOST_SMTP_TLS` | `auto`, `required`, `off` | `auto` |
| `smtp.tls_mode` | `SANDPOST_SMTP_TLS_MODE` | `starttls`, `implicit` | `starttls` |
| `smtp.tls_certificate` | `SANDPOST_SMTP_TLS_CERTIFICATE` | File path | none |
| `smtp.tls_private_key` | `SANDPOST_SMTP_TLS_PRIVATE_KEY` | File path | none |

`tls_mode` decides how encryption starts:

- `starttls`: the client connects in clear text and then switches to TLS with the `STARTTLS` command. Common ports are 25 and 587.
- `implicit`: the connection is encrypted from the first byte. The common port is 465.

`tls` decides when encryption is used:

- `auto`: without a certificate, there is no TLS. With a certificate in `starttls` mode, clients on the network must use TLS and clients on loopback can choose.
- `required`: every client must use TLS. A certificate is needed.
- `off`: there is no TLS, even if you configured a certificate.

In `implicit` mode every connection uses TLS, so a certificate is needed unless `tls` is `off`.

### Certificate files

Set both files or neither. If a file cannot be read, or the key does not match the certificate, Sandpost does not start.

IMAP uses the same certificate unless you give it [its own](./imap.md#certificates). So, with the default IMAP settings, mail clients must also use SSL/TLS after you add an SMTP certificate.

In the TOML file, a relative path starts from the directory of the TOML file. In an environment variable, it starts from the directory where you run Sandpost.

Sandpost reads the files only at startup. Restart it after you renew a certificate.

### Examples

STARTTLS on port 587, for every interface:

```toml
[smtp]
bind_address = "0.0.0.0"
port = 587
auth = "required"
tls = "required"
tls_mode = "starttls"
tls_certificate = "/etc/sandpost/certs/smtp-chain.pem"
tls_private_key = "/etc/sandpost/certs/smtp-key.pem"
```

Implicit TLS on port 465, with environment variables:

```bash
SANDPOST_SMTP_BIND_ADDRESS=0.0.0.0 \
SANDPOST_SMTP_PORT=465 \
SANDPOST_SMTP_TLS_MODE=implicit \
SANDPOST_SMTP_TLS_CERTIFICATE=/etc/sandpost/certs/smtp-chain.pem \
SANDPOST_SMTP_TLS_PRIVATE_KEY=/etc/sandpost/certs/smtp-key.pem \
sandpost
```

### Check the result

The startup summary shows the policy that is active:

```text
SMTP
  Host        127.0.0.1
  Port        587
  Encryption  STARTTLS (required)
  Auth        required (SMTP access credentials, PLAIN/LOGIN)
  Listening   0.0.0.0:587
```

When STARTTLS is required and a client does not use it, `AUTH` gets `538` and `MAIL` gets `530 5.7.0 must issue a STARTTLS command first`.

## Limits

These limits are fixed:

| Limit | Value | Reply when exceeded |
| --- | --- | --- |
| Message size | 10 MiB | `552` |
| Recipients for each message | 100 | `452` |
| Connections at the same time | 32 | `421` |
| Failed sign-ins for each connection | 3 | `421`, then the connection closes |
| Wait for data from the client | 5 minutes | `421` |
| Length of a connection | 15 minutes | `421` |
| TLS handshake | 30 seconds | The connection closes |

## Protocol support

Sandpost supports the SMTP commands that applications use to send mail, with the extensions `PIPELINING`, `SIZE`, `8BITMIME`, `ENHANCEDSTATUSCODES`, `STARTTLS` and `AUTH`.

It does not support `SMTPUTF8`, `CHUNKING`, `DSN`, `EXPN`, `ETRN` or client certificates. `VRFY` always answers `252` and does not say if a mailbox exists. A client must send `EHLO` before `AUTH`.

Sandpost adds a `Return-Path` and a `Received` header to each message. It answers that a message is accepted only after the message is saved.
