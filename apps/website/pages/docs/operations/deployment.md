---
title: Deployment
description: Run a shared Sandpost instance for your team, with HTTPS, SMTP authentication, TLS and backups.
---

# Deployment

This page shows you how to run one Sandpost instance for a whole team. If you use Sandpost only on your own computer, the defaults are enough and you can skip this page.

Sandpost is made for development and staging mail. Do not use it as a production mail server.

## What to do

1. **Put HTTPS in front of the web interface.** Sandpost has no TLS for HTTP. See [below](#put-https-in-front).
2. **Require SMTP sign-in.** This is the default on every address that is not loopback. Create one [SMTP access](../guides/smtp-access.md) for each application.
3. **Add a certificate for SMTP**, so that passwords and mail are encrypted.
4. **Use TLS for IMAP**, or turn IMAP off with `SANDPOST_IMAP_ENABLED=false`.
5. **Keep the data directory on permanent storage**, and [back it up](../configuration/storage.md#backups).
6. **Limit network access.** Use a firewall or a private network, so that only the right computers can reach the ports.
7. **Give each person only the access they need**, with [roles](../guides/users-and-roles.md) and [scopes](../guides/scopes.md).

## Example configuration

Replace `mail.example.test` with your host name. Set `SANDPOST_CONFIG=/etc/sandpost/config.toml` for the service, because Sandpost does not look in `/etc` by itself.

```toml
# /etc/sandpost/config.toml
[http]
bind_address = "127.0.0.1"
port = 8025
public_url = "https://mail.example.test"

[smtp]
bind_address = "0.0.0.0"
port = 587
auth = "required"
tls = "required"
tls_mode = "starttls"
tls_certificate = "/etc/sandpost/certs/chain.pem"
tls_private_key = "/etc/sandpost/certs/key.pem"

[imap]
enabled = true
bind_address = "0.0.0.0"
port = 993
tls = "required"
tls_mode = "implicit"
host = "mail.example.test"

[storage]
data_directory = "/var/lib/sandpost"
```

IMAP uses the SMTP certificate, because no IMAP certificate is set. The certificate must be valid for the name that clients connect to.

On Linux, a normal user often cannot open ports below 1024. Give the service the `CAP_NET_BIND_SERVICE` capability, or use higher ports.

Sandpost reads certificates only at startup. Restart it after each renewal.

## Put HTTPS in front

A reverse proxy receives HTTPS requests from browsers and passes them to Sandpost over plain HTTP. You need three things:

1. A host name only for Sandpost. It does not work under a path, such as `https://example.test/sandpost`.
2. The public address in the Sandpost configuration:

   ```toml
   [http]
   public_url = "https://mail.example.test"
   ```

   The environment variable is `SANDPOST_HTTP_PUBLIC_URL`.

3. A proxy that sends live updates at once. New messages appear in the browser through a connection to `/api/v1/events` that stays open. If the proxy buffers it, new mail appears late.

::: code-group

```text [Caddy]
mail.example.test {
	reverse_proxy 127.0.0.1:8025
}
```

```nginx [nginx]
server {
    listen 443 ssl;
    server_name mail.example.test;

    ssl_certificate     /etc/ssl/sandpost/chain.pem;
    ssl_certificate_key /etc/ssl/sandpost/key.pem;

    location / {
        proxy_pass http://127.0.0.1:8025;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_read_timeout 90s;
    }

    location /api/v1/events {
        proxy_pass http://127.0.0.1:8025;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

:::

Sandpost sends a small signal on the live connection every 15 seconds, so the proxy does not see it as idle.

::: warning Do not forget `public_url`
Without it, sign-in works, but after you reload the page every change fails with `403` and `same_origin_required`. The session cookie is also not marked as `Secure`. [HTTP and web interface](../configuration/http.md#public-url) explains why.
:::

After you start Sandpost, check the **Public URL** row in the startup summary.

Also send visitors from HTTP to HTTPS in the proxy, so that nobody signs in over clear text.

## Run the container on a server

This example keeps the web interface on the server itself, for the reverse proxy, and opens SMTP to the network:

```bash
docker run --detach --name sandpost \
  --restart unless-stopped \
  --publish 587:1025 \
  --publish 127.0.0.1:8025:8025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --mount type=bind,source=/etc/sandpost/certs,target=/etc/sandpost/certs,readonly \
  --env SANDPOST_HTTP_PUBLIC_URL=https://mail.example.test \
  --env SANDPOST_SMTP_TLS=required \
  --env SANDPOST_SMTP_TLS_CERTIFICATE=/etc/sandpost/certs/chain.pem \
  --env SANDPOST_SMTP_TLS_PRIVATE_KEY=/etc/sandpost/certs/key.pem \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
```

The container runs as user `65532`, not as root. This user must be able to read the certificate files. The image has no shell.

IMAP is off in the image. [Install with Docker](../install/docker.md) shows how to turn it on.

## Delivery to real addresses

By default, no captured mail leaves Sandpost. Mail is delivered only if an Owner creates an SMTP Outbound and adds a relay or forward action to a scope. See [Relay and forwarding](../guides/relay-and-forwarding.md).

On a shared instance, decide who has the Owner role with this in mind.

## Size and limits

- Run one Sandpost process for each data directory. You cannot run several copies on the same data.
- SMTP accepts 32 connections at the same time. IMAP accepts 64, and you can [change this number](../configuration/imap.md#settings).
- A message can be up to 10 MiB. Messages and attachments are stored in the database, so plan disk space for them.
- Deleting a message, also permanently, removes it only for the user who deletes it. The message leaves the database only when every user has deleted it permanently, including users who cannot read it, and no IMAP account keeps it. An IMAP account in Mirror mode can also keep a message in the database after you delete it.

## Monitoring

- `GET /api/v1/health` needs no sign-in. It checks the database and the search index, and answers `{"status":"ok","mode":"local-development"}`.
- [`sandpost search status`](./cli.md#search-status) shows if the search index is behind.
- Failed SMTP sign-ins are in the logs at level `info`, with the username.

## Upgrade

1. Read the [release notes](https://github.com/North-Foundry/sandpost/releases).
2. Stop Sandpost and [back up the data directory](../configuration/storage.md#backups).
3. Replace the program or the image.
4. Start Sandpost. It updates the database by itself.

If the update of the database fails, Sandpost does not start and the database stays as it was.

An older version cannot open an upgraded database. To go back, restore the backup and start the old version.

Versions before 1.0 can change behavior. Use an exact version number in your scripts and container files.
