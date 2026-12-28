---
title: Storage
description: Where Sandpost keeps its data, how to move it, and how to back it up and restore it.
---

# Storage

This page shows you where Sandpost keeps its data and how to back it up. By default, everything is in one directory, called the data directory.

## Find the data directory

The startup summary shows it under **Storage**, in the **Data** row. These are the defaults:

| Platform | Directory |
| --- | --- |
| macOS | `~/Library/Application Support/Sandpost` |
| Linux | `$XDG_DATA_HOME/sandpost`, or `~/.local/share/sandpost` when `XDG_DATA_HOME` is not set |
| Windows (desktop app) | `%APPDATA%\Sandpost` |
| Container image | `/data` |

The configuration file is in another place, `~/.sandpost/config.toml`. The command-line program and the [desktop app](../install/desktop.md) use the same default data directory.

## What is in the directory

| Path | Content | Back it up |
| --- | --- | --- |
| `sandpost.sqlite3`, `sandpost.sqlite3-wal`, `sandpost.sqlite3-shm` | The SQLite database: users, settings made in the web interface, and every captured message with its attachments | Yes |
| `outbound-secret.key` | The key that encrypts the passwords of your [SMTP Outbounds](../guides/relay-and-forwarding.md) | Yes |
| `instance.json` | An identifier for this installation | Yes |
| `logs/` | The [log files](./reference.md#logging) | Not needed |
| `spam-engines/` | The spam engines that an Owner downloaded | Not needed. You can download them again |
| `search/` | The search index | Not needed. Sandpost builds it again from the database |

## Back up {#backups}

Stop Sandpost first. While it runs, recent changes can be in the `-wal` file, and a copy can miss them.

Then copy the whole directory:

::: code-group

```bash [Linux]
tar -czf sandpost-backup.tar.gz -C "$HOME/.local/share" sandpost
```

```bash [macOS]
tar -czf sandpost-backup.tar.gz -C "$HOME/Library/Application Support" Sandpost
```

:::

If you moved the database or the key file out of the data directory, copy them too.

::: warning Keep the key with the database
Without `outbound-secret.key`, Sandpost cannot read the stored SMTP Outbound passwords. It starts with a new key, and you must type each password again. All other data still works.

A copy of the whole directory contains both the encrypted passwords and the key. Protect your backups. To keep the key apart from the database, [move the key file](#move-the-key-file).
:::

## Restore

1. Stop Sandpost.
2. Replace the data directory with the copy from your backup.
3. Start the same version of Sandpost, or a newer one.

If the backup has no `search/` directory, Sandpost builds the index before it starts to accept mail.

## Change the location

```toml
[storage]
data_directory = "/var/lib/sandpost"
database_path = "sandpost.sqlite3"
```

| TOML field | Environment variable | Default |
| --- | --- | --- |
| `storage.data_directory` | `SANDPOST_DATA_DIRECTORY` | The directory for your platform |
| `storage.database_path` | `SANDPOST_DATABASE_PATH` | `sandpost.sqlite3` |

- A relative `data_directory` in the TOML file starts from the directory of the TOML file.
- A relative `database_path` starts from the data directory.
- `~` and variables such as `$HOME` are not expanded in the TOML file.

Sandpost does not move existing data. To move it, stop Sandpost, move the whole directory, change the setting and start again.

### Move the key file

```toml
[outbound]
secret_key_file = "/etc/sandpost/outbound-secret.key"
```

The environment variable is `SANDPOST_OUTBOUND_SECRET_KEY_FILE`. A relative path starts from the data directory.

Stop Sandpost and move the existing file before you change the setting. If there is no file at the new path, Sandpost creates a new key there, and the stored passwords can no longer be read.

On Linux and macOS, Sandpost creates the file so that only its owner can read it. If the file exists but is damaged, Sandpost does not start and does not replace it.

## One process for each directory

Only one Sandpost process can use a data directory. A second one stops with this error:

```text
Error: Unavailable("search writer is already running: lock acquisition failed because the operation would block")
```

This also happens when you start the command-line program while the desktop app is running, because they use the same directory.

## Database upgrades

A new version of Sandpost can change the structure of the database. It does this by itself at startup. The changes are applied together: if one fails, none is kept and Sandpost does not start.

An older version cannot open a database that a newer version has changed. Back up before you upgrade, so that you can go back.

To see or control these changes, use [`sandpost migrate`](../operations/cli.md#migrate).
