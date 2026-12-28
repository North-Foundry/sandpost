---
title: Send your first email
description: Send test mail to Sandpost with Python or curl, and set up common frameworks to send to it.
---

# Send your first email

This page shows how to send a test message to Sandpost and how to connect your application. Any program that can send mail over SMTP works.

| Setting | Default value |
| --- | --- |
| Host | `127.0.0.1` |
| Port | `1025` |
| Encryption | None |
| Username and password | See below |

## Do I need a password?

It depends on the address where the SMTP server listens:

- **No password needed** on `127.0.0.1`. This is the default for the command-line program and the desktop app. Only programs on the same computer can connect.
- **Password required** on any other address, such as `0.0.0.0`. This is the default in the container image.

The summary that Sandpost prints at startup shows the rule in use, in the **SMTP** section, on the **Auth** line. To change it, see [SMTP listener](./configuration/smtp.md).

## Send without a password

::: code-group

```bash [Python]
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

```bash [curl]
cat > message.eml <<'MAIL'
From: dev@sender.test
To: developer@recipient.test
Subject: Hello from curl

Captured locally.
MAIL

curl --silent --show-error smtp://127.0.0.1:1025 \
  --mail-from dev@sender.test \
  --mail-rcpt developer@recipient.test \
  --crlf \
  --upload-file message.eml
```

:::

::: tip Keep `--crlf` in the curl command
SMTP lines must end with CRLF, but text files on macOS and Linux end lines with LF. Without `--crlf`, Sandpost closes the connection and does not save the message.
:::

## Send with a password

First create an SMTP access, which is a username and password for one application:

1. As an Owner, open **Administration → SMTP → Inbound** in the sidebar.
2. Select **Create SMTP Access** and give it a name.
3. Copy the username and password. Sandpost shows the password only once.

Then put both values in environment variables:

```bash
export SANDPOST_SMTP_USERNAME='laravel-staging-8e7e4b'
export SANDPOST_SMTP_PASSWORD='paste-the-generated-password'
```

::: code-group

```bash [Python]
python3 - <<'PYMAIL'
import os
import smtplib
from email.message import EmailMessage

message = EmailMessage()
message['From'] = 'app@staging.test'
message['To'] = 'customer@example.test'
message['Subject'] = 'Authenticated hello'
message.set_content('Sent with an SMTP access.')

with smtplib.SMTP('127.0.0.1', 1025) as smtp:
    smtp.login(os.environ['SANDPOST_SMTP_USERNAME'], os.environ['SANDPOST_SMTP_PASSWORD'])
    smtp.send_message(message)
PYMAIL
```

```bash [curl]
curl --silent --show-error smtp://127.0.0.1:1025 \
  --user "${SANDPOST_SMTP_USERNAME}:${SANDPOST_SMTP_PASSWORD}" \
  --mail-from app@staging.test \
  --mail-rcpt customer@example.test \
  --crlf \
  --upload-file message.eml
```

:::

The curl command uses the `message.eml` file from the previous section. Keep the braces in `"${SANDPOST_SMTP_USERNAME}:${SANDPOST_SMTP_PASSWORD}"`, because zsh can read `$NAME:` in a different way.

### If the server uses TLS

| Server setting | Python | curl |
| --- | --- | --- |
| STARTTLS | Call `smtp.starttls()` before `smtp.login(…)` | Add `--ssl-reqd` |
| Implicit TLS | Use `smtplib.SMTP_SSL` | Use an `smtps://` URL |

With a self-signed certificate, curl also needs `--cacert` and the path of the certificate.

## Configure your application

These examples use the default port and an SMTP access. If your server does not need a password, remove the username and password lines.

::: code-group

```dotenv [Laravel (.env)]
MAIL_MAILER=smtp
MAIL_HOST=127.0.0.1
MAIL_PORT=1025
MAIL_USERNAME=laravel-staging-8e7e4b
MAIL_PASSWORD=paste-the-generated-password
```

```python [Django (settings.py)]
EMAIL_BACKEND = "django.core.mail.backends.smtp.EmailBackend"
EMAIL_HOST = "127.0.0.1"
EMAIL_PORT = 1025
EMAIL_HOST_USER = "django-staging-1a2b3c"
EMAIL_HOST_PASSWORD = "paste-the-generated-password"
EMAIL_USE_TLS = False
```

```ruby [Rails (config/environments/staging.rb)]
config.action_mailer.delivery_method = :smtp
config.action_mailer.smtp_settings = {
  address: "127.0.0.1",
  port: 1025,
  user_name: "rails-staging-1a2b3c",
  password: ENV.fetch("SANDPOST_SMTP_PASSWORD"),
  authentication: :plain
}
```

```ts [Node.js (Nodemailer)]
import nodemailer from 'nodemailer'

const transport = nodemailer.createTransport({
  host: '127.0.0.1',
  port: 1025,
  secure: false,
  auth: {
    user: process.env.SANDPOST_SMTP_USERNAME,
    pass: process.env.SANDPOST_SMTP_PASSWORD,
  },
})

await transport.sendMail({
  from: 'app@staging.test',
  to: 'customer@example.test',
  subject: 'Hello from Node.js',
  text: 'Captured by Sandpost.',
})
```

:::

If your application runs in a container, `127.0.0.1` is the container itself, not your computer. In the same Docker Compose project, use the service name of Sandpost as the host. See [Docker Compose](./install/docker.md#docker-compose).

Sandpost supports the sign-in methods `AUTH PLAIN` and `AUTH LOGIN`. An SMTP access can allow only one of them, and can require TLS. See [SMTP access credentials](./guides/smtp-access.md).

## Check the result

New mail appears in the inbox without a reload. To check from a script, sign in and list the newest messages:

```bash
SANDPOST_URL=http://127.0.0.1:8025
TOKEN=$(curl --silent --request POST "${SANDPOST_URL}/api/v1/login" \
  --header 'content-type: application/json' \
  --data '{"email":"owner@example.test","password":"use-a-long-unique-password"}' \
  | python3 -c 'import json, sys; print(json.load(sys.stdin)["token"])')

curl --silent "${SANDPOST_URL}/api/v1/messages?limit=5" \
  --header "authorization: Bearer ${TOKEN}"
```

The response is a JSON array of messages, newest first. `limit` accepts a number from 1 to 100. See the [HTTP API reference](./reference/http-api.md).

## If sending fails

| Reply | What it means |
| --- | --- |
| `530 5.7.0` | The server needs a password, or needs STARTTLS first. The text of the reply says which. |
| `535 5.7.8`<br>(curl: *Login denied*) | The username or password is wrong, or the access is disabled. |
| `538 5.7.11` | The access or the server requires TLS. Use STARTTLS or implicit TLS before you sign in. |
| `534 5.7.9` | The access does not allow this sign-in method. |
| `554 5.7.1` | The access stopped being valid after the application signed in. Check it, then connect again. |
| `552 5.3.4` | The message is larger than 10 MiB. |
| `452 4.5.3` | The message has more than 100 recipients. |
| `421 4.3.2` | 32 connections are already open. Try again later. |
| `421 4.7.0` | Sign-in failed three times on this connection. |
| No reply, connection closed | A line of the message ends with LF instead of CRLF, or is longer than 1,000 bytes. With curl, add `--crlf`. |

See also [Troubleshooting](./operations/troubleshooting.md).
