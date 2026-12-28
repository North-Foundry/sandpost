---
title: Storage
description: Where Sandpost keeps its data, how to move it, and how to back it up and restore it.
---

# Storage

Sandpost keeps its data in one directory, called the data directory.

## Find the data directory

The startup summary shows it under **Storage**, in the **Data** row. These are the defaults:

- **macOS:** `~/Library/Application Support/Sandpost`
- **Linux:** `~/.local/share/sandpost`, or `$XDG_DATA_HOME/sandpost` when `XDG_DATA_HOME` is set
- **Windows (desktop app):** `%APPDATA%\Sandpost`
- **Container image:** `/data`

The configuration file and your own [spam rules](../guides/spam-checks.md#use-your-own-rules) are in another place, `~/.sandpost`. The command-line program and the [desktop app](../install/desktop.md) use the same default data directory.

## What is in the directory

These files need a backup:

- `sandpost.sqlite3`, and the files with the same name that end in `-wal` and `-shm`: the database, with users, settings and every captured message.
- `outbound-secret.key`: the key that encrypts the passwords of your [SMTP outbounds](../guides/relay-and-forwarding.md).
- `instance.json`: an identifier for this installation.

These do not:

- `search/`: the search index. Sandpost builds it again from the database.
- `spam-engines/`: the spam engines. An Owner can download them again.
- `logs/`: the [log files](./reference.md#logging).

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

Also copy `~/.sandpost`, if you have a configuration file or your own spam rules there. If you moved the database or the key file out of the data directory, copy them too.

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

Or set `SANDPOST_DATA_DIRECTORY` and `SANDPOST_DATABASE_PATH`. A relative `database_path` starts from the data directory. `~` and `$HOME` do not work in the TOML file.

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

A new version of Sandpost can change the structure of the database. It does this by itself at startup.

An older version cannot open a database that a newer version has changed. Back up before you upgrade, so that you can go back.

To see or control these changes, use [`sandpost migrate`](../operations/cli.md#migrate).
