---
title: Settings
description: Change the appearance, language and notifications of Sandpost on your device, and how the desktop app starts and stops.
---

# Settings

The **Settings** page changes how Sandpost looks and behaves on your device. Every user can open it, whatever their role.

Select your name at the bottom of the sidebar, then **Settings**. In the desktop app you can also press <kbd>⌘</kbd><kbd>,</kbd> on macOS or <kbd>Ctrl</kbd>+<kbd>,</kbd> on Windows.

Changes apply immediately. Sandpost saves them on this device, not in your account. If you use another browser, or both a browser and the desktop app, set them again there.

::: tip Looking for ports, TLS or limits?
Those settings belong to the server, not to this page. See [Configuration overview](../configuration/index.md).
:::

## Appearance

### Mode

Choose **Light**, **Dark** or **System**. **System** follows the appearance of your computer and is the default.

A theme can have only one look. Mode is then disabled, and the accent decides whether the theme is light or dark.

### Theme and accent

**Theme** changes the colors, fonts and shapes of the interface. The default is **Sandpost**.

**Accent** changes the main color. It appears only for themes that offer a choice. Sandpost remembers the accent of each theme.

### Interface size

*Desktop app only.* Makes text and controls smaller or larger, from 70% to 150% in steps of 10%. 100% is the normal size. In a browser, use the zoom of the browser.

### Opening animation

*Desktop app only.* Turns the animation at the start of the app on or off. It is on by default. You can skip it with a click or a key. It never plays if your system is set to reduce motion.

## General

### New mail notifications

Shows a system notification for each new email that you can read. Select the notification to open the message. If more than three emails arrive together, you get one notification with their number, which opens the Inbox.

In the desktop app, notifications are on by default. In a browser, Sandpost asks you once in the user menu: **Get notified of new mail?** If you select **Yes, notify me**, the browser also asks for its own permission.

You get notifications only while Sandpost is open and you are signed in. In a browser, keep a Sandpost tab open.

If the switch is disabled, the text below it says why:

| Text | What to do |
| --- | --- |
| **The browser allows them only over HTTPS or on localhost.** | Open Sandpost with an `https://` address, or on `localhost` or `127.0.0.1` |
| **Blocked: allow notifications for this site in the browser, then come back here.** | Change the permission of the site in the browser settings |
| **This browser does not support them.** | Use another browser. Browsers on Android are not supported |

### Language

Sandpost is available in English, Français, Italiano, Español, Deutsch and Dansk. The first time, it uses the language of your browser or system if it is one of these, and English if not.

The language also changes the format of dates and numbers. It does not change your mail, the names of your folders or the query language.

You can also change the language and the mode from the user menu, or on the sign-in page.

### Keep running in the background

*Desktop app on macOS only.* When this is on, SMTP, IMAP and HTTP continue to run after you quit the app. It is on by default. When it is off, quitting stops everything.

See [Keep the servers running on macOS](../install/desktop.md#keep-the-servers-running-on-macos).

### Start Sandpost at login

*Desktop app on macOS only.* Decides what happens when you log in to your Mac:

| Choice | What happens |
| --- | --- |
| **No** | Sandpost starts only when you open it. This is the default. |
| **In the background** | The servers start without a window. Available only when **Keep running in the background** is on. |
| **With the window** | The servers start and the window opens. |
