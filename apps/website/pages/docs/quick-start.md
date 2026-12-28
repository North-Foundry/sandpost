---
title: Quick start
description: Run Sandpost, create the first account and capture your first email in a few minutes.
---

# Quick start

This guide helps you run Sandpost, create the first account and capture a test email.

Do you want a normal app with a window? Install the [desktop app](./install/desktop.md) for macOS or Windows, then continue with [step 3](#send-a-test-email).

## 1. Start Sandpost

::: code-group

```bash [Container]
docker run --detach --name sandpost \
  --publish 127.0.0.1:8025:8025 \
  --publish 127.0.0.1:1025:1025 \
  --mount type=volume,source=sandpost-data,target=/data \
  --env SANDPOST_SMTP_AUTH=optional \
  --read-only \
  ghcr.io/north-foundry/sandpost:%VERSION%
docker logs sandpost
```

```bash [macOS (Apple silicon)]
VERSION=%VERSION%
PLATFORM=macos-arm64
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/sandpost-${VERSION}-${PLATFORM}.tar.gz"
tar -xzf "sandpost-${VERSION}-${PLATFORM}.tar.gz"
./sandpost
```

```bash [Linux (x86-64)]
VERSION=%VERSION%
PLATFORM=linux-x86_64
curl -fLO "https://github.com/North-Foundry/sandpost/releases/download/v${VERSION}/sandpost-${VERSION}-${PLATFORM}.tar.gz"
tar -xzf "sandpost-${VERSION}-${PLATFORM}.tar.gz"
./sandpost
```

:::

The container command sets `SANDPOST_SMTP_AUTH=optional`, so you can send mail without a password. This is suitable here because the ports are open only to your own computer. Do not use it on a shared server.

When Sandpost is ready, it prints a summary. On a new installation, the summary ends with a setup key:

```text
INSTANCE NOT INITIALIZED

Complete the initial setup using the web interface.
Local setup URL: http://127.0.0.1:8025/setup

Bootstrap secret:
SP-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX

Ready to receive mail.
```

With the container, `docker logs sandpost` shows this text. If it is empty, wait a moment and run it again.

## 2. Create the first account

1. Open `http://127.0.0.1:8025/setup`.
2. Copy the value under **Bootstrap secret**, paste it into **Setup key** and select **Continue**.
3. Enter your name, your email address and a password of at least 12 characters. Select **Create account**.
4. Sign in with the new account.

This account is the Owner of the instance. If you lose the key before you finish, restart Sandpost to get a new one. See [First-run setup](./first-run.md).

## 3. Send a test email {#send-a-test-email}

Run this in another terminal. It needs Python 3:

```bash
python3 - <<'PYMAIL'
import smtplib
from email.message import EmailMessage

message = EmailMessage()
message['From'] = 'dev@sender.test'
message['To'] = 'developer@recipient.test'
message['Subject'] = 'Hello Sandpost'
message.set_content('Captured locally.')

with smtplib.SMTP('127.0.0.1', 1025) as smtp:
    smtp.send_message(message)
PYMAIL
```

The message appears in the inbox. You do not need to reload the page.

## 4. Connect your application

Set the SMTP host of your application to `127.0.0.1` and the port to `1025`. Leave the username and password empty, and turn TLS off. [Send your first email](./first-email.md) has examples for Laravel, Django, Rails and Node.js.

## Next steps

- [Change the addresses and ports](./configuration/index.md).
- [Invite your team](./guides/users-and-roles.md) and [decide who reads what](./guides/scopes.md).
- [Connect a mail client](./guides/imap-accounts.md) with IMAP.
- Install Sandpost permanently: [desktop app](./install/desktop.md), [command-line program](./install/binary.md) or [container](./install/docker.md).
