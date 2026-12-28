---
title: Install the binary
description: Download, check and install the Sandpost command-line program on macOS or Linux, or build it from source.
---

# Install the binary

This page shows how to install Sandpost as one program, `sandpost`, that you run in a terminal or as a service. The web interface is included. You do not need a database server or other software.

On macOS or Windows, you can also install the [desktop app](./desktop.md).

## Available files

| System | File |
| --- | --- |
| macOS, Apple silicon | `sandpost-%VERSION%-macos-arm64.tar.gz` |
| Linux, x86-64 | `sandpost-%VERSION%-linux-x86_64.tar.gz` |

There is no file for macOS on Intel, for Linux on ARM64 or for Windows. On Linux ARM64, use the [container](./docker.md). On Windows, use the desktop app.

The Linux program is built on Ubuntu 26.04 and needs glibc, so it may not start on older distributions. It does not run on Alpine. If it does not start on your system, use the container or [build from source](#build-from-source).

## Download and check

::: code-group

```bash [macOS]
curl -fLO https://github.com/North-Foundry/sandpost/releases/download/v%VERSION%/sandpost-%VERSION%-macos-arm64.tar.gz
curl -fLO https://github.com/North-Foundry/sandpost/releases/download/v%VERSION%/SHA256SUMS
shasum -a 256 --check --ignore-missing SHA256SUMS
```

```bash [Linux]
curl -fLO https://github.com/North-Foundry/sandpost/releases/download/v%VERSION%/sandpost-%VERSION%-linux-x86_64.tar.gz
curl -fLO https://github.com/North-Foundry/sandpost/releases/download/v%VERSION%/SHA256SUMS
sha256sum --check --ignore-missing SHA256SUMS
```

:::

The last command must print `OK` after the file name. If it does not, delete the file and download it again.

## Install

In the same folder, extract the archive and copy the program to a folder on your `PATH`:

::: code-group

```bash [macOS]
tar -xzf sandpost-%VERSION%-macos-arm64.tar.gz
sudo mkdir -p /usr/local/bin
sudo install -m 0755 sandpost /usr/local/bin/sandpost
```

```bash [Linux]
tar -xzf sandpost-%VERSION%-linux-x86_64.tar.gz
sudo mkdir -p /usr/local/bin
sudo install -m 0755 sandpost /usr/local/bin/sandpost
```

:::

If you have no administrator rights, extract the archive and use a folder in your home. Check that it is on your `PATH`:

```bash
mkdir -p "$HOME/.local/bin"
install -m 0755 sandpost "$HOME/.local/bin/sandpost"
```

::: tip If macOS blocks the program
The program is not signed by an Apple developer. macOS blocks it if you downloaded the archive with a browser. Before you install it, run this command in the folder where you extracted it:

```bash
xattr -d com.apple.quarantine sandpost
```

Files downloaded with `curl` do not have this problem.
:::

## Run

```bash
sandpost
```

Sandpost starts and prints its addresses. The first time, it also prints a setup key. Continue with [First-run setup](../first-run.md).

To stop it, press <Kbd>Ctrl+C</Kbd>. Sandpost finishes the work in progress for up to six seconds and then exits.

If another program already uses one of the ports, `sandpost` stops with the error `Address already in use`. Stop that program or [change the port](../configuration/index.md).

### Where data is stored

| System | Default data folder |
| --- | --- |
| macOS | `~/Library/Application Support/Sandpost` |
| Linux | `$XDG_DATA_HOME/sandpost`, or `~/.local/share/sandpost` if `XDG_DATA_HOME` is not set |

Settings are optional and go in `~/.sandpost/config.toml`. Sandpost does not create this file. The startup summary shows both locations. To change the data folder, see [Storage](../configuration/storage.md).

On macOS, the desktop app uses the same folder. See [Share data with the command-line program](./desktop.md#share-data-with-the-command-line-program).

### Run it as a service

On a Linux server, run Sandpost with systemd or another service manager. Give it a user of its own and set `SANDPOST_DATA_DIRECTORY` to a folder that this user can write to. The setup key is in the log of the service.

At first, only programs on the server can connect. Read [Deployment](../operations/deployment.md) before you open Sandpost to other computers.

## Upgrade

1. Read the release notes.
2. Stop Sandpost and make a copy of the data folder.
3. Download the new version and install it in the same place.
4. Start Sandpost. It updates the database when it starts.

## Build from source

You need:

- Rust 1.100 or newer, with Cargo
- a C compiler
- Node.js 24
- Yarn 4, which Corepack installs

```bash
git clone --branch v%VERSION% --depth 1 https://github.com/North-Foundry/sandpost.git
cd sandpost
corepack enable
yarn install --immutable
yarn workspace @sandpost/frontend build
cargo build --release --locked -p sandpost
./target/release/sandpost
```

Build the frontend before the program, as shown. Cargo puts the web interface inside the program. Without it, Sandpost serves only the API.

## Uninstall

Stop Sandpost and remove the program:

```bash
sudo rm /usr/local/bin/sandpost
```

If you installed it in your home, remove `~/.local/bin/sandpost` instead.

This keeps your data. To delete the captured mail, the accounts and the settings too, remove the folders. **You cannot undo this:**

::: code-group

```bash [macOS]
rm -ri "$HOME/Library/Application Support/Sandpost" "$HOME/.sandpost"
```

```bash [Linux]
rm -ri "${XDG_DATA_HOME:-$HOME/.local/share}/sandpost" "$HOME/.sandpost"
```

:::

On macOS, this also deletes the data of the desktop app.
