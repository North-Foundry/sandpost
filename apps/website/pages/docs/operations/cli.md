---
title: CLI and maintenance
description: The commands of the sandpost program, for starting the server and for search index and database maintenance.
---

# CLI and maintenance

Without arguments, `sandpost` starts the server. The other commands do maintenance on the same data:

- `sandpost search status` shows if the search index is up to date.
- `sandpost search rebuild` builds the search index again.
- `sandpost migrate status` lists the changes that were applied to the database.
- `sandpost migrate up` applies missing changes.
- `sandpost migrate rollback` undoes the latest group of changes.

The two `status` commands work while the server runs. For the others, stop the server first.

::: warning Use the same settings as the server
Each command reads the same [configuration](../configuration/index.md) as the server. Set the same `SANDPOST_CONFIG`, `SANDPOST_DATA_DIRECTORY` and other variables. If you do not, the command works on another data directory.
:::

There is no `--help` or `--version` option.

## Start the server

```bash
sandpost
```

Sandpost prints a summary with its addresses. Logs go to standard error and to [files in the data directory](../configuration/reference.md#logging).

To stop it, press <Kbd>Ctrl+C</Kbd> or send `SIGTERM`.

## Search status {#search-status}

```bash
sandpost search status
```

```text
search: latest=7 indexed=7 pending=0
```

`pending` is the number of changes that are not in the index yet. When it is `0`, search is up to date.

Use the same version of Sandpost as your server, because this command also applies missing database changes.

## Search rebuild {#search-rebuild}

Stop the server, then run:

```bash
sandpost search rebuild
```

This builds the index again from the database and prints the new status. You rarely need it: the server rebuilds the index at startup when it is missing or damaged.

An Owner can also rebuild the index without stopping the server, with `POST /api/v1/search/rebuild`. See the [HTTP API](../reference/http-api.md).

## Migrate {#migrate}

A migration is a change to the structure of the database. The server applies missing migrations by itself at startup, so you do not need these commands for a normal upgrade.

### `migrate status`

```bash
sandpost migrate status
```

The number at the start of each line is the batch, which is a group of migrations that were applied together. A new installation has one batch, and each upgrade that changes the database adds another.

### `migrate up`

Stop the server, then run:

```bash
sandpost migrate up
```

### `migrate rollback`

Stop the server and [back up the data directory](../configuration/storage.md#backups), then run:

```bash
sandpost migrate rollback
```

This undoes only the latest batch.

::: danger Rollback deletes data
Undoing a migration removes the tables it created and everything in them. If `migrate status` shows `batches=1`, a rollback removes the whole database content, including users and all captured mail.
:::

## Run commands in Docker

Status commands can run in the container while it works:

```bash
docker exec sandpost /sandpost search status
docker exec sandpost /sandpost migrate status
```

For the other commands, stop the container and start a temporary one on the same volume:

```bash
docker stop sandpost
docker run --rm \
  --mount type=volume,source=sandpost-data,target=/data \
  ghcr.io/north-foundry/sandpost:%VERSION% search rebuild
docker start sandpost
```

## Send test traffic {#development-and-load-testing-tools}

The source repository has a second program, `sandpost-test-runner`. It is not in the release archives. It sends invented mail to a running server, which helps you try search or see how the interface works with many messages.

Run it from a [source checkout](../install/binary.md):

```bash
# Send 50,000 messages to 127.0.0.1:1025.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 50k

# Send one HTML message to an address that you choose.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 1 --format html --to developer@example.test
```

`--host` and `--port` choose another server. If it needs a sign-in, add `--username` and put the password in the variable `SANDPOST_SMTP_PASSWORD`.
