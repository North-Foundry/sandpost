---
title: Troubleshooting
description: Find and fix common problems with Sandpost startup, sign-in, SMTP, reverse proxies, IMAP and search.
---

# Troubleshooting

This page helps you find the cause of a problem. Start with the startup summary and the logs, then look for your symptom below.

## Read the startup summary and the logs

The startup summary shows the configuration file, the data directory, and the address and security of each listener. To see more detail in the logs, run:

```bash
SANDPOST_LOG_LEVEL=debug sandpost
```

Owners can also read the log files in **Administration → Logs**, and prepare a problem report there.

With Docker, use `docker logs sandpost`. With systemd, use `journalctl --unit sandpost`.

## Startup

### Sandpost stops with a configuration error

The message names the setting and the reason. Common causes are:

- a key or section with a spelling mistake;
- a wrong type, such as `port = "1025"` instead of `port = 1025`;
- uppercase letters in a TOML choice, such as `"Auto"` instead of `"auto"`;
- `yes` or `1` in a variable that accepts only `true` or `false`;
- a file named by `SANDPOST_CONFIG` that does not exist;
- a [removed variable](../configuration/reference.md#removed-variables), such as `SANDPOST_SMTP_LISTEN`;
- a section from a newer version of Sandpost;
- a `max_scope_depth` that is lower than the depth of your scopes.

### `Address already in use`

```text
Error: Custom { kind: AddrInUse, error: "SMTP listener 127.0.0.1:1025: Address already in use (os error 48)" }
```

Another program uses the port. It can be another Sandpost, such as the desktop app. Find it:

```bash
lsof -nP -iTCP:1025 -sTCP:LISTEN
```

Stop that program, or choose other ports:

```bash
SANDPOST_SMTP_PORT=2525 SANDPOST_HTTP_PORT=9025 SANDPOST_IMAP_PORT=2143 sandpost
```

The [desktop app](../install/desktop.md) starts even when a port is in use. It opens the port when the other program releases it.

### `search writer is already running`

Another Sandpost process uses the same data directory. It can be a server, the desktop app or a maintenance command. Stop it, or use another [data directory](../configuration/storage.md#change-the-location).

### `IMAP on a non-loopback address needs a TLS certificate`

You changed the IMAP address, but there is no certificate. Choose one:

- [set a certificate](../configuration/imap.md#use-imap-from-other-computers);
- keep IMAP on `127.0.0.1`;
- turn IMAP off with `SANDPOST_IMAP_ENABLED=false`;
- on a network you trust, accept clear text with `SANDPOST_IMAP_TLS=off`.

### Certificate errors

Check that both files are set, that Sandpost can read them, that they are PEM files and that the key matches the certificate. In Docker, user `65532` must be able to read them.

For a relative path in the TOML file, Sandpost looks in the directory of that file. For a path in a variable, it looks in the directory where you run Sandpost.

### `migration history contains unknown or missing scripts or invalid batches`

The database was changed by a newer version of Sandpost, or it comes from an early development build.

- If you went back to an older version, start the newer version again, or restore the backup from before the upgrade.
- If the database comes from a development build, use a new data directory.

Sandpost does not change the database when this happens.

### `does not contain a 64-character hexadecimal key`

The file `outbound-secret.key` is damaged. Restore it from a [backup](../configuration/storage.md#backups). If you have no copy, move the file away and start again: Sandpost creates a new key, and you must type the passwords of your SMTP Outbounds again.

## Setup and sign-in

### I lost the setup key

Restart Sandpost. It prints a new key at each start until the first Owner exists.

### The setup key is not accepted

Use the key from the latest start. Older keys do not work. Copy the whole value under **Bootstrap secret**, including `SP-`.

### I was signed out

These are the possible causes:

- You signed in without **Remember me**, and 24 hours passed or Sandpost restarted.
- An Owner saved a change to your account.

Select **Remember me** to stay signed in after a restart.

## Behind a reverse proxy

### Changes fail with `same_origin_required`

Sandpost does not know its public address. Often this starts after you reload the page. Set the address that you see in the browser:

```toml
[http]
public_url = "https://mail.example.test"
```

Restart Sandpost and check the **Public URL** row in the startup summary. The scheme, the host name and the port must be the same as in the browser.

### New mail does not appear until I reload

The proxy buffers the live connection at `/api/v1/events`. Turn buffering off for this path, as in the [nginx example](./deployment.md#put-https-in-front).

### Pages are empty or assets are missing

Sandpost must be at the root of its own host name. It does not work under a path such as `/sandpost`.

## SMTP

### `530 5.7.0 authentication required`

This server needs a sign-in. This is the default in Docker and on every address that is not loopback. Create an [SMTP access](../guides/smtp-access.md) and use it in your application.

For a server that only you can reach, you can set `SANDPOST_SMTP_AUTH=optional` instead.

### `530 5.7.0 must issue a STARTTLS command first`

This server accepts only encrypted connections. Turn on STARTTLS in your application.

### `535 5.7.8 authentication credentials invalid`

The username or password is wrong, or the access is disabled. You cannot see an old password again, but you can generate a new one.

After three failed attempts, the connection closes with `421`.

### `538 5.7.11` or `534 5.7.9`

- `538` means that the sign-in needs an encrypted connection. Turn on TLS in your application.
- `534` means that this access does not allow the sign-in method, `PLAIN` or `LOGIN`. Change the application or the settings of the access.

### `552`

The message is larger than 10 MiB. You cannot change this limit.

### The application cannot connect

Sandpost probably listens on `127.0.0.1`, so other computers and containers cannot reach it. Check the **Listening** row in the startup summary.

- From another computer, set `SANDPOST_SMTP_BIND_ADDRESS=0.0.0.0` and open the port in the firewall. SMTP then needs a sign-in.
- From another container, put both containers on the same Docker network and use the name of the Sandpost container as the host. Inside a container, `localhost` is the container itself.

## Mail

### A user sees no mail

The user probably has **Scoped** mail access. Check in **Administration** that a [scope](../guides/scopes.md) is assigned to them and that its filter matches some mail.

### Search does not find a message

New messages are searchable after a short moment. Check the index:

```bash
sandpost search status
```

If `pending` stays above `0`, look at the logs. Then [rebuild the index](./cli.md#search-rebuild).

### Mail is not relayed or forwarded

Open **SMTP Outbound** in **Administration** and look at the **Deliveries** tab. It shows each attempt and its error. If you see nothing there, no action was used for the message. See [Relay and forwarding](../guides/relay-and-forwarding.md).

This message means that the mail server is on your computer or in a private network:

```text
internal destinations are refused unless the [outbound] allow_internal_addresses setting is enabled
```

Set `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=true` if you want to allow this.

## Web interface

### The browser shows no interface

The startup summary has no **Web UI** row when the program was built without the interface. The release archives and the container image always include it. If you build from source, build the interface first, then the program:

```bash
yarn workspace @sandpost/frontend build
cargo build --release --locked -p sandpost
```

## IMAP

### The mail client cannot sign in

- Check in the startup summary that IMAP is on.
- Compare the host, port and connection security in the mail client with those in **IMAP Accounts**.
- With the default settings, choose no encryption in the mail client.
- Check that the account is not disabled. If its password was generated again, use the new one.
- After many failed attempts, Sandpost refuses sign-ins for up to 15 minutes. See [Failed sign-ins](../configuration/imap.md#failed-sign-ins).

### The mail client was disconnected

This happens when the mode or the password of the account changes, or when the account is disabled. After a change of mode, the client downloads the mail again, because each mode has its own mailboxes.

### Drafts or sent mail cannot be saved

Sandpost accepts the copy of a sent message only if it captured that message, so sending through another SMTP server gives an error. It never accepts drafts. Set the client to keep drafts and sent mail on your computer.
