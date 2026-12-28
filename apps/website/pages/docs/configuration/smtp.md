---
title: SMTP listener
description: Configure the Sandpost SMTP address, authentication and TLS.
---

# SMTP listener

This server receives mail from your applications. You can see its settings in the web interface, but you can change them only in the [configuration](./index.md). To send captured mail to a real server, see [Relay and forwarding](../guides/relay-and-forwarding.md).

## Address

```toml
[smtp]
bind_address = "127.0.0.1"
port = 1025
```

Or set `SANDPOST_SMTP_BIND_ADDRESS` and `SANDPOST_SMTP_PORT`.

With the default address, only programs on the same computer can send mail. Use `0.0.0.0` to accept connections on every IPv4 interface.

Ports below 1024 often need extra privileges. With Docker, you can publish such a port without them, for example `--publish 587:1025`.

## Authentication policy

```toml
[smtp]
auth = "auto"
```

Or set `SANDPOST_SMTP_AUTH`. The values are:

- `auto`, the default: a sign-in is optional on loopback addresses, such as `127.0.0.1`, and required on any other address.
- `required`: everybody must sign in.
- `optional`: nobody must sign in.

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

The environment variables have the same names, such as `SANDPOST_SMTP_TLS_CERTIFICATE`. [All settings](./reference.md#smtp) lists them.

`tls_mode` decides how encryption starts:

- `starttls`: the client connects in clear text and then switches to TLS with the `STARTTLS` command. Common ports are 25 and 587.
- `implicit`: the connection is encrypted from the first byte. The common port is 465.

`tls` decides when encryption is used:

- `auto`: without a certificate, there is no TLS. With a certificate in `starttls` mode, clients on the network must use TLS and clients on loopback can choose.
- `required`: every client must use TLS. A certificate is needed.
- `off`: there is no TLS, even if you configured a certificate.

### Certificate files

Set both files or neither. In the TOML file, a relative path starts from the directory of that file.

Sandpost reads the files only at startup. Restart it after you renew a certificate.

IMAP uses the same certificate unless you give it [its own](./imap.md#certificates). So, with the default IMAP settings, mail clients must also use SSL/TLS after you add an SMTP certificate.

### Example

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

A message can be up to 10 MiB, with up to 100 recipients. These limits are fixed. [Limits and status](../reference/limits.md) lists the others and the supported SMTP extensions.
