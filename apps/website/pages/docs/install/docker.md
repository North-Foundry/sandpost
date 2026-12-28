---
title: Install with Docker
description: Run the Sandpost container image, keep its data, change its settings and upgrade it.
---

# Install with Docker

This page shows how to run Sandpost in a container and keep its data when you replace the container. The image is public and works on x86-64 (`linux/amd64`) and ARM64 (`linux/arm64`).

## Run the container

```bash
docker run --detach --name sandpost \
  --publish 127.0.0.1:8025:8025 \
  --publish 127.0.0.1:1025:1025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
```

- `--publish 127.0.0.1:…` opens the ports only to your own computer. Before you remove `127.0.0.1:`, read [Deployment](../operations/deployment.md).
- `--mount` keeps all data in a Docker volume named `sandpost-data`.
- `--read-only` protects the rest of the container file system. Sandpost writes its data only to `/data`.

Always write the full version in the image name. There is no `latest` tag for prereleases.

Read the setup key:

```bash
docker logs sandpost
```

Then open `http://127.0.0.1:8025/setup` and follow [First-run setup](../first-run.md).

::: warning Applications need a password
In the container, applications must sign in to send mail. Create an [SMTP access](../guides/smtp-access.md) for each one, or [accept mail without a password](#accept-mail-without-credentials).
:::

To stop and start the container:

```bash
docker stop sandpost
docker start sandpost
```

When you stop it, Sandpost finishes the work in progress for up to six seconds and then exits.

## Accept mail without credentials

If only you use this instance, you can let applications send without a password. Add this option to `docker run`, before the image name:

```bash
  --env SANDPOST_SMTP_AUTH=optional \
```

Every program that can reach the port can then send mail to Sandpost, including other containers on the same network. For a shared server, use SMTP accesses.

## Docker Compose

Save this as `compose.yaml`:

```yaml
services:
  sandpost:
    image: ghcr.io/north-foundry/sandpost:%VERSION%
    read_only: true
    restart: unless-stopped
    ports:
      - "127.0.0.1:8025:8025"
      - "127.0.0.1:1025:1025"
    volumes:
      - sandpost-data:/data

volumes:
  sandpost-data:
```

Start it and read the setup key:

```bash
docker compose up --detach
docker compose logs sandpost
```

Other services in the same Compose project send mail to host `sandpost`, port `1025`.

## Change settings

Pass any setting from the [configuration reference](../configuration/reference.md) as an environment variable:

```bash
docker run --detach --name sandpost \
  --publish 127.0.0.1:8025:8025 \
  --publish 127.0.0.1:1025:1025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --env SANDPOST_LOG_LEVEL=info,sandpost_application=debug \
  --env SANDPOST_MAX_SCOPE_DEPTH=3 \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
```

You can also use a TOML file. Mount it in the container and give its path in `SANDPOST_CONFIG`:

```bash
mkdir -p config
cat > config/config.toml <<'TOML'
[sandpost]
log_level = "info"
max_scope_depth = 3
TOML

docker run --detach --name sandpost \
  --publish 127.0.0.1:8025:8025 \
  --publish 127.0.0.1:1025:1025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --mount type=bind,source="$(pwd)/config/config.toml",target=/etc/sandpost/config.toml,readonly \
  --env SANDPOST_CONFIG=/etc/sandpost/config.toml \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
```

Environment variables win over the file. The image already sets some of them, listed in [Image defaults](#image-defaults), so change those with `--env` and not in the file.

Sandpost reads its settings only when it starts. In the startup summary, **Storage → Configuration** shows the file it read. Use absolute paths in the file, such as `/etc/sandpost/certs/chain.pem`.

### Image defaults

| Variable | Value | Effect |
| --- | --- | --- |
| `HOME` | `/data` | The default settings file is `/data/.sandpost/config.toml` |
| `SANDPOST_DATA_DIRECTORY` | `/data` | All data is in `/data` |
| `SANDPOST_HTTP_BIND_ADDRESS` | `0.0.0.0` | The web interface accepts connections from outside the container |
| `SANDPOST_HTTP_PORT` | `8025` | Port of the web interface and the API |
| `SANDPOST_SMTP_BIND_ADDRESS` | `0.0.0.0` | SMTP accepts connections from outside the container, so it requires a password |
| `SANDPOST_SMTP_PORT` | `1025` | SMTP port |
| `SANDPOST_IMAP_ENABLED` | `false` | IMAP is off |

## Enable IMAP

IMAP is off in the image. In a container it needs a TLS certificate, because it must accept connections from outside. Put the certificate chain and the private key, in PEM format, in a `certs` folder:

```bash
docker run --detach --name sandpost \
  --publish 127.0.0.1:8025:8025 \
  --publish 127.0.0.1:1025:1025 \
  --publish 127.0.0.1:1143:1143 \
  --mount type=volume,source=sandpost-data,target=/data \
  --mount type=bind,source="$(pwd)/certs",target=/etc/sandpost/certs,readonly \
  --env SANDPOST_IMAP_ENABLED=true \
  --env SANDPOST_IMAP_BIND_ADDRESS=0.0.0.0 \
  --env SANDPOST_IMAP_TLS_CERTIFICATE=/etc/sandpost/certs/chain.pem \
  --env SANDPOST_IMAP_TLS_PRIVATE_KEY=/etc/sandpost/certs/key.pem \
  --env SANDPOST_IMAP_HOST=localhost \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
```

- User ID `65532`, which runs Sandpost in the container, must be able to read both files.
- `SANDPOST_IMAP_HOST` is the host name that Sandpost shows to users. Use a name that is in the certificate.
- Mail clients must connect with SSL/TLS, not STARTTLS.

On your own computer, you can set `SANDPOST_IMAP_TLS=off` in place of the certificate. Passwords then travel without encryption. See [IMAP listener](../configuration/imap.md).

## Where the data is

Keep all of `/data`. It contains:

| Path | Content |
| --- | --- |
| `/data/sandpost.sqlite3`, with `-wal` and `-shm` files | Users, settings, credentials and all messages with their attachments |
| `/data/outbound-secret.key` | The key that decrypts the passwords of [SMTP Outbounds](../guides/relay-and-forwarding.md) |
| `/data/instance.json` | Information about the installation |
| `/data/search/` | The search index. Sandpost rebuilds it if it is missing |

### Use a folder of the host

To keep the data in a host folder in place of a volume, first give the folder to user ID `65532`:

```bash
mkdir -p ./sandpost-data
sudo chown 65532:65532 ./sandpost-data
```

Then use this option in `docker run`:

```bash
  --mount type=bind,source="$(pwd)/sandpost-data",target=/data \
```

## Back up

Stop the container first, so that the copy is complete:

```bash
docker stop sandpost
docker run --rm \
  --mount type=volume,source=sandpost-data,target=/data,readonly \
  --mount type=bind,source="$(pwd)",target=/backup \
  alpine tar -czf /backup/sandpost-data.tar.gz -C /data .
docker start sandpost
```

Keep the backup private. It contains the captured mail and the key for SMTP Outbound passwords.

## Upgrade

1. Read the release notes and make a backup.
2. Pull the new image.
3. Remove the old container. The volume stays.

   ```bash
   docker stop sandpost
   docker rm sandpost
   ```

4. Run the same `docker run` command as before, with the new version.

Sandpost updates the database when it starts.

## Maintenance commands

The image also contains the [maintenance commands](../operations/cli.md). You can read the status while Sandpost runs:

```bash
docker exec sandpost /sandpost search status
docker exec sandpost /sandpost migrate status
```

Commands that change data need Sandpost to be stopped:

```bash
docker stop sandpost
docker run --rm \
  --mount type=volume,source=sandpost-data,target=/data \
  ghcr.io/north-foundry/sandpost:%VERSION% search rebuild
docker start sandpost
```

## Check that it is running

```bash
curl --fail --silent http://127.0.0.1:8025/api/v1/health
```

This address needs no sign-in. The answer contains `"status":"ok"` when Sandpost works. Run the check from outside the container: the image has no shell and no HTTP client, so a Docker `HEALTHCHECK` with `curl` does not work.

## Build the image yourself

```bash
git clone --branch v%VERSION% --depth 1 https://github.com/North-Foundry/sandpost.git
cd sandpost
docker build --tag sandpost:%VERSION% .
```

The build needs BuildKit, which current Docker versions use by default. It builds for the processor of your computer. Then use `sandpost:%VERSION%` as the image name.

To also run the project's smoke tests, build the `verification` target. This does not change the final image:

```bash
docker build --target verification .
```

The final image contains the `sandpost` program, a list of trusted certificate authorities and the license. It runs as user and group ID `65532`, not as root.
