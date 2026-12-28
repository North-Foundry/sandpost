---
title: SMTP access credentials
description: Create, change and disable the credentials that applications use to send mail to Sandpost.
---

# SMTP access credentials

This page shows you how to create a username and password for an application that sends mail to Sandpost. Sandpost calls this pair an **SMTP access**. Only Owners can manage them.

## When you need one

You need an SMTP access when the SMTP server requires authentication. By default, this is the case when it listens on an address that other machines can reach, as in the container image. You can also require it everywhere with `smtp.auth = "required"`.

On a local address such as `127.0.0.1`, authentication is optional by default. See [Authentication policy](../configuration/smtp.md#authentication-policy).

Create one access for each application or environment, such as "Laravel staging" or "CI pipeline". You can then disable one without affecting the others.

## Create an access

1. Open **Administration → SMTP** (`/admin/smtp-access`).
2. Select **Create SMTP Access**.
3. Enter a **Name**. You can also choose a **Username**. If you leave it empty, Sandpost creates one from the name, such as `laravel-staging-8e7e4b`.
4. Save the host, port, username and password. You can use **Copy connection details**.
5. Select **I have saved my credentials**, then **Done**.

::: warning The password is shown only once
Sandpost stores only a hash of the password. If you lose it, generate a new one.
:::

A username has 3 to 64 letters, digits or `. _ - + @`, and starts with a letter or digit. Each username must be unique. You cannot change the name or the username later.

To use the credentials in your application, see [Send your first email](../first-email.md#configure-your-application).

### Create an access over HTTP

An Owner can do the same with the API:

```bash
curl --silent --request POST "${SANDPOST_URL}/api/v1/smtp/accesses" \
  --header "authorization: Bearer ${TOKEN}" \
  --header 'content-type: application/json' \
  --data '{"name":"Laravel staging"}'
```

The `201` response contains the `access`, its `password` and the `server` connection details. To get a token, see [Check the result](../first-email.md#check-the-result).

## Authentication settings

Each access has its own sign-in rules. To change them, open the row menu, select **Edit** and look under **Authentication**.

| Setting | Effect | Reply when the rule is not met |
| --- | --- | --- |
| **Require an encrypted connection (TLS)** | The application must use TLS | `538 5.7.11 this account requires an encrypted connection` |
| **Allow AUTH PLAIN**, **Allow AUTH LOGIN** | The application can use this sign-in method. At least one must stay on | `534 5.7.9 authentication mechanism not allowed for this account` |

In the web interface, new accesses require TLS when the server offers encryption. In the API, they do not require TLS unless you set `requires_encryption` to `true`. Both sign-in methods are allowed by default.

New rules also apply to applications that are already connected. If a connection no longer meets the rules, its next message is refused with `554`.

## Rotate, disable and delete

Use the row menu of an access:

| Action | Effect |
| --- | --- |
| **Regenerate password…** | Creates a new password and shows it once. The old one stops working |
| **Disable** | Refuses sign-ins and messages until you select **Enable** |
| **Delete** | Removes the access permanently. Mail already captured stays |

All three take effect immediately, also for applications that are already connected. A connected application gets `554 5.7.1 SMTP access credentials are no longer valid` for its next message.

## When sign-in fails

A wrong username, a wrong password and a disabled access all give the same reply:

```text
535 5.7.8 authentication credentials invalid
```

After three failed attempts, Sandpost replies `421 4.7.0 too many authentication failures` and closes the connection.

Without TLS, the password travels in clear text. If the server is reachable over a network, [configure TLS](../configuration/smtp.md#tls).

## What an access does not do

- **It does not control who can read the mail.** Sandpost does not record which access sent a message. Use [scopes](./scopes.md) to control reading.
- **It does not sign in to the web interface or to IMAP.** Those use [user accounts](./users-and-roles.md) and [IMAP accounts](./imap-accounts.md).
- **It does not send mail to real recipients.** Nothing is delivered unless an Owner sets up [relay and forwarding](./relay-and-forwarding.md).
