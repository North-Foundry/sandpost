---
title: IMAP listener
description: Turn the Sandpost IMAP listener on or off, change its address and secure it with TLS.
---

# IMAP listener

This page shows you how to configure the server that lets people read captured mail in a mail client, such as Thunderbird or Apple Mail. Each user creates their own [IMAP accounts](../guides/imap-accounts.md) in the web interface.

IMAP is on by default and listens only on the same computer. In the container image it is off by default.

## Settings

```toml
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
```

| TOML field | Environment variable | Default | Meaning |
| --- | --- | --- | --- |
| `imap.enabled` | `SANDPOST_IMAP_ENABLED` | `true` | `true` or `false` |
| `imap.bind_address` | `SANDPOST_IMAP_BIND_ADDRESS` | `127.0.0.1` | Interface address |
| `imap.port` | `SANDPOST_IMAP_PORT` | `1143` | Port |
| `imap.tls` | `SANDPOST_IMAP_TLS` | `auto` | `auto`, `required` or `off` |
| `imap.tls_mode` | `SANDPOST_IMAP_TLS_MODE` | `implicit` | `implicit` or `starttls` |
| `imap.tls_certificate` | `SANDPOST_IMAP_TLS_CERTIFICATE` | SMTP certificate | PEM certificate chain |
| `imap.tls_private_key` | `SANDPOST_IMAP_TLS_PRIVATE_KEY` | SMTP private key | PEM private key |
| `imap.host` | `SANDPOST_IMAP_HOST` | Address of the listener | Host name that users see in the connection instructions |
| `imap.max_connections` | `SANDPOST_IMAP_MAX_CONNECTIONS` | `64` | Connections at the same time, from 1 to 10000 |

## Turn IMAP off

```bash
SANDPOST_IMAP_ENABLED=false sandpost
```

The startup summary then says `disabled (SANDPOST_IMAP_ENABLED=false)`. Accounts, folders and mail are kept, and they work again when you turn IMAP back on.

## Use IMAP from other computers

On a network address, IMAP needs a TLS certificate. Without one, Sandpost does not start, because passwords would travel in clear text.

```toml
[imap]
bind_address = "0.0.0.0"
port = 993
tls = "required"
tls_mode = "implicit"
tls_certificate = "/etc/sandpost/certs/imap-chain.pem"
tls_private_key = "/etc/sandpost/certs/imap-key.pem"
host = "mail.example.test"
```

Set `host` to the name that mail clients use. The certificate must be valid for this name.

## TLS

`tls_mode` decides how encryption starts:

- `implicit`: the connection is encrypted from the first byte. The common port is 993.
- `starttls`: the client connects in clear text and then switches to TLS. The common port is 143.

`tls` decides when encryption is used:

- `auto`: with a certificate, IMAP uses TLS. In `starttls` mode, clients on the network must use it and clients on loopback can choose. Without a certificate, IMAP works in clear text and only on loopback.
- `required`: every client must use TLS. A certificate is needed.
- `off`: there is no TLS on any address. Use this only on a network you trust.

### Certificates

If you do not set an IMAP certificate, IMAP uses the [SMTP certificate](./smtp.md#tls). If you set one of the two IMAP files, you must set the other one too.

Relative paths work as they do for SMTP. Restart Sandpost after you renew a certificate.

If you use a self-signed certificate, each mail client or operating system must be told to trust it.

## Failed sign-ins

After three failed sign-ins, the connection closes. Sandpost also counts failures over 15 minutes. It refuses more sign-ins after 20 failures from one client address or 50 failures for one username.

## Protocol support

Sandpost supports IMAP4rev1 with `IDLE`, `UIDPLUS`, `MOVE`, `UNSELECT`, `NAMESPACE`, `ID`, `CHILDREN`, `LITERAL-`, `SASL-IR` and `STARTTLS`.

`APPEND` never saves a message. Sandpost accepts the copy of a message that it already captured and drops it, and refuses everything else, such as drafts. `CONDSTORE`, `QRESYNC`, `LIST-EXTENDED` and IMAP4rev2 are not supported.
