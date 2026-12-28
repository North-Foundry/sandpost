---
title: CLI and maintenance
description: The commands of the sandpost program, for starting the server and for search index and database maintenance.
---

# CLI and maintenance

This page lists the commands of the `sandpost` program. Without arguments it starts the server. The other commands do maintenance on the same data.

| Command | What it does | While the server runs |
| --- | --- | --- |
| `sandpost` | Starts the server | |
| `sandpost search status` | Shows if the search index is up to date | Works |
| `sandpost search rebuild` | Builds the search index again | Refused |
| `sandpost migrate status` | Lists the database changes that were applied | Works |
| `sandpost migrate` or `sandpost migrate up` | Applies missing database changes | Refused |
| `sandpost migrate rollback` | Undoes the latest group of database changes | Refused |

::: warning Use the same settings as the server
Each command reads the same [configuration](../configuration/index.md) as the server. Set the same `SANDPOST_CONFIG`, `SANDPOST_DATA_DIRECTORY` and other variables. If you do not, the command works on another data directory.
:::

There is no `--help` or `--version` option. With a wrong command, Sandpost prints the accepted ones:

```text
Error: Custom { kind: Other, error: "usage: sandpost [--frontend-proxy-url URL|search rebuild|search status|migrate [up|status|rollback]]" }
```

## Start the server

```bash
sandpost
```

At startup, Sandpost applies missing database changes, checks the search index and opens its ports. Then it prints a summary to standard output. Logs go to standard error, and to [files in the data directory](../configuration/reference.md#logging).

To stop it, press <kbd>Ctrl</kbd>+<kbd>C</kbd> or send `SIGTERM`. Sandpost stops accepting connections and gives current work up to six seconds to finish.

The option `--frontend-proxy-url URL` is only for work on the Sandpost interface. See [Frontend proxy](../configuration/http.md#frontend-proxy).

## Search status {#search-status}

```bash
sandpost search status
```

```text
search: latest=7 indexed=7 pending=0
```

| Field | Meaning |
| --- | --- |
| `latest` | Number of the newest change in the database |
| `indexed` | Number of the newest change in the search index |
| `pending` | Changes that are not in the index yet |

When `pending` is `0`, search is up to date.

This command opens the database as the server does. If the database does not exist, it is created. If the program is newer than the database, missing changes are applied. Use the same version as your server.

## Search rebuild {#search-rebuild}

Stop the server, then run:

```bash
sandpost search rebuild
```

This builds the index again from the database and prints the new status. You rarely need it: the server rebuilds the index at startup when it is missing or damaged.

If the server is running, the command fails:

```text
Error: Unavailable("search writer is already running: lock acquisition failed because the operation would block")
```

An Owner can also rebuild the index without stopping the server, with `POST /api/v1/search/rebuild`. See the [HTTP API](../reference/http-api.md).

## Migrate {#migrate}

A migration is a change to the structure of the database. The server applies missing migrations by itself at startup, so you do not need these commands for a normal upgrade.

### `migrate status`

```bash
sandpost migrate status
```

```text
migrations: applied=59 batches=1
1	0001_create_migrations_table.sql
1	0002_create_users_table.sql
1	0003_create_smtp_accesses_table.sql
…
```

The number at the start of each line is the batch. A batch is a group of migrations that were applied together. A new installation has one batch, and each upgrade that changes the database adds another.

The total grows with new versions. If the database does not exist yet, the command prints `Error: Unavailable`.

### `migrate up`

Stop the server, then run:

```bash
sandpost migrate up
```

```text
migrations: up to date
```

The missing migrations are applied together. If one fails, none is kept.

### `migrate rollback`

Stop the server and [back up the data directory](../configuration/storage.md#backups), then run:

```bash
sandpost migrate rollback
```

This undoes only the latest batch and prints each migration that it undoes.

::: danger Rollback deletes data
Undoing a migration removes the tables it created and everything in them. If `migrate status` shows `batches=1`, a rollback removes the whole database content, including users and all captured mail.
:::

If the server is running, `migrate up` and `migrate rollback` fail:

```text
Error: Custom { kind: Other, error: "stop the running Sandpost instance before migrating: lock acquisition failed because the operation would block" }
```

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

## Exit status

| Status | Meaning |
| --- | --- |
| `0` | The command worked, or the server stopped normally |
| `1` | Something failed. The reason is on standard error |

## Send test traffic {#development-and-load-testing-tools}

The source repository has a second program, `sandpost-test-runner`. It is not in the release archives. It sends invented mail to a running server, which helps you try search or see how the interface works with many messages.

Run it from a [source checkout](../install/binary.md):

```bash
# Send 50,000 messages to 127.0.0.1:1025.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 50k

# Send groups of 50, 10, 1 and 50 messages, with ten seconds between them.
cargo run --locked -p sandpost-test-runner -- mail-burst tiny --pattern '50,10,1,50' --interval 10s

# Send one HTML message to an address that you choose.
cargo run --locked -p sandpost-test-runner -- mail-burst full --count 1 --format html --to developer@example.test
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--host` | `127.0.0.1` | SMTP server |
| `--port` | `1025` | SMTP port |
| `--format` | `txt` | `txt`, `html` or `newsletter` |
| `--to` | `developer@sandpost.test` | Recipient |
| `--username` | none | Username of an [SMTP access](../guides/smtp-access.md) |
| `--password-env` | `SANDPOST_SMTP_PASSWORD` | Name of the variable that holds the password |
| `--interval` | `1s` | `tiny` only: pause between groups |
| `--cycles` | `1` | `tiny` only: how many times to repeat. `0` repeats until you press <kbd>Ctrl</kbd>+<kbd>C</kbd> |

A pattern can also contain pauses and random sizes, such as `'50,10s,10,1s,rand(10,100)'`.

The same program can test a Sandpost build from start to end. It starts its own server with temporary data:

```bash
cargo build --locked -p sandpost
cargo run --locked -p sandpost-test-runner -- smoke-test
```
