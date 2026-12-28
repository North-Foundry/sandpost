---
title: Install the binary
description: Download, check and install the Sandpost command-line program on macOS or Linux, run it as a service or build it from source.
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
VERSION=%VERSION%
PLATFORM=macos-arm64
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/sandpost-${VERSION}-${PLATFORM}.tar.gz"
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/SHA256SUMS"
shasum -a 256 --check --ignore-missing SHA256SUMS
```

```bash [Linux]
VERSION=%VERSION%
PLATFORM=linux-x86_64
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/sandpost-${VERSION}-${PLATFORM}.tar.gz"
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/SHA256SUMS"
sha256sum --check --ignore-missing SHA256SUMS
```

:::

The last command must print `OK` after the file name. If it does not, delete the file and download it again.

## Install

In the same terminal, extract the archive and copy the program to a folder on your `PATH`:

```bash
tar -xzf "sandpost-${VERSION}-${PLATFORM}.tar.gz"
sudo mkdir -p /usr/local/bin
sudo install -m 0755 sandpost /usr/local/bin/sandpost
```

If you have no administrator rights, use a folder in your home. Check that it is on your `PATH`:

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

To stop it, press <kbd>Ctrl</kbd>+<kbd>C</kbd>. Sandpost finishes the work in progress for up to six seconds and then exits.

If another program already uses one of the ports, `sandpost` stops with the error `Address already in use`. Stop that program or [change the port](../configuration/index.md).

### Where data is stored

| System | Default data folder |
| --- | --- |
| macOS | `~/Library/Application Support/Sandpost` |
| Linux | `$XDG_DATA_HOME/sandpost`, or `~/.local/share/sandpost` if `XDG_DATA_HOME` is not set |

Settings are optional and go in `~/.sandpost/config.toml`. Sandpost does not create this file. The startup summary shows both locations. To change the data folder, see [Storage](../configuration/storage.md).

On macOS, the desktop app uses the same folder. See [Share data with the command-line program](./desktop.md#share-data-with-the-command-line-program).

## Run as a Linux service

This example runs Sandpost with systemd and a user of its own. First create the user and the settings file:

```bash
sudo useradd --system --home-dir /var/lib/sandpost --create-home --shell /usr/sbin/nologin sandpost
sudo mkdir -p /etc/sandpost
sudo tee /etc/sandpost/config.toml > /dev/null <<'TOML'
[storage]
data_directory = "/var/lib/sandpost"
TOML
```

Then create the service:

```bash
sudo tee /etc/systemd/system/sandpost.service > /dev/null <<'UNIT'
[Unit]
Description=Sandpost development email catcher
After=network-online.target
Wants=network-online.target

[Service]
User=sandpost
Group=sandpost
Environment=SANDPOST_CONFIG=/etc/sandpost/config.toml
ExecStart=/usr/local/bin/sandpost
Restart=on-failure
TimeoutStopSec=15

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now sandpost
```

Read the setup key:

```bash
journalctl --unit sandpost --output cat | grep --after-context 1 'Bootstrap secret'
```

If your user cannot read the system log, add `sudo` before `journalctl`.

With these settings, only programs on the server can connect. Read [Deployment](../operations/deployment.md) before you open Sandpost to other computers.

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
