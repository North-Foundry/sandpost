---
title: SMTP access credentials
description: Create, change and disable the credentials that applications use to send mail to Sandpost.
---

# SMTP access credentials

An SMTP access is a username and password that an application uses to send mail to Sandpost. Only Owners can manage them.

You need one when the SMTP server requires a sign-in. By default, this is the case on every address that other computers can reach, and in the container image. On `127.0.0.1` a sign-in is optional. To change this, see [Authentication policy](../configuration/smtp.md#authentication-policy).

## Create an access

1. Open **Administration → SMTP → Inbound** and select **Create SMTP Access**.
2. Enter a **Name**. You can also choose a **Username**. If you leave it empty, Sandpost creates one. Then select **Create SMTP Access**.
3. Save the host, port, username and password. The password is shown only once.
4. Select **I have saved my credentials**, then **Done**.

Create one access for each application, such as "Laravel staging" or "CI pipeline". You can then disable one without affecting the others.

To use the credentials, see [Configure your application](../first-email.md#configure-your-application). To create an access from a script, use the [HTTP API](../reference/http-api.md#smtp-access).

## Change an access

The row menu of an access has these actions:

- **Edit** sets how the application must sign in: whether TLS is required, and whether `AUTH PLAIN` and `AUTH LOGIN` are allowed.
- **Regenerate password…** creates a new password and shows it once. The old one stops working.
- **Disable** refuses sign-ins and messages until you select **Enable**.
- **Delete** removes the access. Mail already captured stays.

Changes take effect immediately, also for applications that are already connected.

## When sign-in fails

- `535 5.7.8`: the username or password is wrong, or the access is disabled.
- `538 5.7.11`: the sign-in needs TLS. Turn on encryption in your application. The server must have a [certificate](../configuration/smtp.md#tls).
- `534 5.7.9`: the access does not allow this sign-in method, `PLAIN` or `LOGIN`.

After three failed attempts, Sandpost closes the connection with `421`.

::: warning Use TLS on a network
Without TLS, the password travels in clear text. If other computers can reach the server, [configure TLS](../configuration/smtp.md#tls).
:::

## What an access does not do

An access does not control who can read the mail, and Sandpost does not record which access sent a message. To control reading, use [scopes](./scopes.md).
