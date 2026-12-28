---
title: Install the desktop app
description: Install the Sandpost app on macOS or Windows, and learn where its data is, how it starts and how it stops.
---

# Install the desktop app

Use the desktop app to run Sandpost on your own computer. It includes the SMTP, IMAP and HTTP servers and the interface in one window, so you do not need a terminal or a setup key.

| System | File |
| --- | --- |
| macOS 13 or newer, Apple silicon | `sandpost-desktop-%VERSION%-macos-arm64.dmg` |
| Windows, x64 | `sandpost-desktop-%VERSION%-windows-x64-setup.exe` |

There is no app for macOS on Intel or for Linux. On Linux, use the [command-line program](./binary.md) or the [container](./docker.md).

## Install on macOS

1. [Download](/#download) the `.dmg` file and open it.
2. Drag **Sandpost** to **Applications**.
3. Open Sandpost from the Applications folder. macOS blocks it the first time, because the app is not notarized by Apple.
4. Open **System Settings → Privacy & Security**, find the message about Sandpost and select **Open Anyway**.

Each release also has a `.zip` file with the same app.

## Install on Windows

1. [Download](/#download) the `-setup.exe` file and open it.
2. The installer is not signed, so Windows may show a warning. To continue, select **More info**, then **Run anyway**.
3. Follow the installer. It installs Sandpost for your user only, unless you choose all users. You can also change the folder.

To check a file before you open it, compare it with `SHA256SUMS` from the [release page](https://github.com/North-Foundry/sandpost/releases).

## Start for the first time

1. Open Sandpost.
2. Under **Create your account**, enter your name, your email address and a password of at least 12 characters. This is an account in your own Sandpost, not an online account.
3. Sign in. **Remember me** is already selected, so you stay signed in the next time.

Then set your application to send mail to `127.0.0.1`, port `1025`, without a password. See [Send your first email](../first-email.md).

### Welcome dialog on macOS

The first time you open the app, a dialog asks two questions: what happens when you quit, and what happens when you log in to your Mac. You can change both answers in [Settings](../guides/settings.md). If you select **Later**, the dialog appears again at the next start.

## What the app runs

While the app is open, other programs can use the same servers as with the command-line program:

| Server | Default address | Use |
| --- | --- | --- |
| SMTP | `127.0.0.1:1025` | Your applications send mail here |
| HTTP | `127.0.0.1:8025` | The API, and the web interface in a browser |
| IMAP | `127.0.0.1:1143` | Mail clients connect here |

## Quit the app

On macOS, closing the window does not stop the servers. Select the Dock icon to open the window again. To quit the app, press <Kbd>⌘Q</Kbd>. By default, the servers keep running.

On Windows, closing the window quits the app and stops the servers.

### Keep the servers running on macOS

When you quit the app, SMTP, IMAP and HTTP continue to run. The Dock shows that Sandpost is running in the background. Personas and outbound deliveries also continue, but there are no notifications until you open the app again.

To stop the servers too, do one of these:

- In the **Sandpost** menu, select **Quit and Stop Server** (<Kbd>⌥⌘Q</Kbd>).
- If the app is already closed, use **Stop Running in Background** in the Dock.

If you always want to stop everything when you quit, turn off **Keep running in the background** in [Settings](../guides/settings.md).

This is not available on Windows, where the servers always stop with the app.

### Start at login on macOS

In [Settings](../guides/settings.md), **Start Sandpost at login** has three choices: **No**, **In the background** and **With the window**. The change takes effect the next time you log in to your Mac.

**In the background** starts only the servers, without a window. It needs **Keep running in the background** to be on.

If you turn off the Sandpost item in macOS System Settings, Sandpost does not start at login, but its own setting still shows your last choice.

## If a port is busy

If another program uses one of the ports, for example Sandpost in Docker, the app still opens. The service that cannot start shows a **!** in the sidebar, next to **SMTP** or **IMAP**. Open that page to see the reason, for example:

> Another program is using port 1025. Close it and Sandpost starts the service by itself.

Sandpost tries again every two seconds. It never changes to another port by itself, because your applications would still send to the old one. A problem with HTTP appears on the **SMTP** page, and the app window works as usual without it.

To use another port, change the settings.

## Data and settings

| | macOS | Windows |
| --- | --- | --- |
| Data: mail, accounts, search index | `~/Library/Application Support/Sandpost` | `%APPDATA%\Sandpost` |
| Settings file for ports and servers | `~/.sandpost/config.toml` | `%USERPROFILE%\.sandpost\config.toml` |

The settings file is optional and Sandpost does not create it. For example, to use another SMTP port, create the file with this content and restart the app:

```toml
[smtp]
port = 2525
```

On macOS, use **Quit and Stop Server** before you open the app again. Otherwise the servers continue with the old settings.

The app reads the same settings as the command-line program. See [Configuration overview](../configuration/index.md). Theme, language and other choices about the interface are in [Settings](../guides/settings.md).

### Share data with the command-line program

On macOS, the app and the `sandpost` command use the same data folder and the same settings file. You find the same mail and accounts in both.

- Run only one of them at a time. The second one stops with the error `search writer is already running`. Servers that the app left running in the background count too: use **Quit and Stop Server** first.
- Use the same version of both. A newer version updates the database, and an older one may then refuse to open it.

To keep them separate, give the command-line program another folder:

```bash
SANDPOST_DATA_DIRECTORY="$HOME/sandpost-cli-data" sandpost
```

If you run both at the same time with separate folders, give them different ports too.

## Inspect the HTML of an email

The app has developer tools for emails, like those of a browser. Open a message with HTML and select **Inspect** in the preview. The inspector opens in its own window, where you can look at the elements and the CSS of the email.

To keep it below the email instead, select **Dock inspector below the email**, next to **Inspect**. Drag the divider to change its height, and select **Inspect** again to close it. Sandpost remembers your choice.

The inspector is not available in a browser.

## Get help

The **Help** menu opens the release notes and the page to report a problem. **Copy Diagnostic Information** copies the versions of Sandpost and of your system, to paste in the report. It contains nothing about you or your mail.

## Upgrade

The app does not update itself. To upgrade:

1. Quit the app. On macOS, use **Quit and Stop Server**.
2. Make a copy of the [data folder](#data-and-settings). Sandpost is a prerelease, so do not skip this step.
3. Download the new version and install it over the old one. Your data stays.

## Uninstall

1. Quit the app. On macOS, first set **Start Sandpost at login** to **No**, then use **Quit and Stop Server**.
2. On macOS, move Sandpost from Applications to the Trash. On Windows, remove it in **Settings → Apps**.

Your mail and accounts stay on the computer. To delete them, delete the data folder and the `.sandpost` folder in your home. **You cannot undo this.** On macOS, it also deletes the data of the command-line program.
