---
title: Settings
description: Turn on new mail notifications, and choose how the desktop app runs in the background and starts at login.
---

# Settings

Select your name at the bottom of the sidebar, then **Settings**. In the desktop app you can also press <Kbd>⌘,</Kbd> on macOS or <Kbd>Ctrl+,</Kbd> on Windows.

Here you also choose the theme and the language. Changes apply immediately, and only on this device.

For ports, TLS and limits, see [Configuration overview](../configuration/index.md).

## New mail notifications

Shows a system notification for each new email that you can read. In the desktop app, notifications are on by default. In a browser, turn them on here and allow them when the browser asks.

Keep the Sandpost window or browser tab open: when it is closed, you get no notifications.

A browser allows notifications only if you open Sandpost with an `https://` address, or on `localhost` or `127.0.0.1`.

## Keep running in the background

*Desktop app on macOS only.* SMTP, IMAP and HTTP continue to run after you quit the app. This is on by default. When it is off, quitting stops everything.

See [Keep the servers running on macOS](../install/desktop.md#keep-the-servers-running-on-macos).

## Start Sandpost at login

*Desktop app on macOS only.* Decides what happens when you log in to your Mac:

- **No:** Sandpost starts only when you open it. This is the default.
- **In the background:** the servers start without a window. This needs **Keep running in the background**.
- **With the window:** the servers start and the window opens.
