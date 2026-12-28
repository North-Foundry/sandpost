---
title: IMAP listener
description: Turn the Sandpost IMAP listener on or off, change its address and secure it with TLS.
---

# IMAP listener

This server lets people read captured mail in a mail client, such as Thunderbird or Apple Mail. Each user creates their own [IMAP accounts](../guides/imap-accounts.md) in the web interface.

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

The environment variables have the same names, such as `SANDPOST_IMAP_PORT`. [All settings](./reference.md#imap) lists them.

## Turn IMAP off

```bash
SANDPOST_IMAP_ENABLED=false sandpost
```

Accounts, folders and mail are kept, and they work again when you turn IMAP back on.

## Use IMAP from other computers

On a network address, use a TLS certificate:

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

On a network that you trust, such as a VPN or a test environment, you can work without a certificate. Set `tls = "off"`: without a certificate and without this setting, Sandpost does not start. Passwords and mail then travel in clear text.

## TLS

`tls_mode` decides how encryption starts:

- `implicit`: the connection is encrypted from the first byte. The common port is 993.
- `starttls`: the client connects in clear text and then switches to TLS. The common port is 143.

`tls` decides when encryption is used:

- `auto`: with a certificate, IMAP uses TLS. In `starttls` mode, clients on the network must use it and clients on loopback can choose. Without a certificate, IMAP works in clear text and only on loopback.
- `required`: every client must use TLS. A certificate is needed.
- `off`: there is no TLS on any address.

### Certificates

If you do not set an IMAP certificate, IMAP uses the [SMTP certificate](./smtp.md#tls). If you set one of the two IMAP files, you must set the other one too.

Restart Sandpost after you renew a certificate.

If you use a self-signed certificate, each mail client or operating system must be told to trust it.

## Failed sign-ins

After three failed sign-ins, the connection closes. Sandpost also counts failures over 15 minutes. It refuses more sign-ins after 20 failures from one client address or 50 failures for one username.
