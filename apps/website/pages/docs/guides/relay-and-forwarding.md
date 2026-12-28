---
title: Relay and forwarding
description: Send selected captured mail to a real SMTP server, either to its original recipients or to addresses you choose.
---

# Relay and forwarding

By default, Sandpost keeps every message and delivers nothing. An Owner can send selected mail on to a real SMTP server, for example to see a message in a real inbox.

You need two things:

- An **SMTP outbound**: the connection to a real SMTP server, with a list of the recipients it may reach.
- A **routing action** on a [scope](./scopes.md): the rule that says which mail to send through that outbound.

```mermaid How a captured message is delivered
flowchart TB
  A[Captured message] --> B[Most specific scope]
  B --> C[Relay or forward action]
  C --> D[SMTP outbound and its allowlist]
  D --> E[Real SMTP server]
  class D accent
```

## A safe first setup

This setup forwards some messages to your own address. Nobody else can receive anything.

1. Open **Administration → SMTP → Outbound** and select **New outbound**.
2. In **Connection**, enter a name and the host, port and security of your SMTP server.
3. In **Authentication**, enter the username and password, if your server needs them.
4. In **Sender and recipients**, write only your own address in **Allowed recipients**.
5. Select **Test connection**, which sends no mail. Then select **Create outbound**.
6. Open the scope whose mail you want to forward, and select the **Routing** tab. If you have no scope yet, [create one](./scopes.md#create-a-scope) with a narrow filter, such as `subject contains "Welcome"`.
7. Select **Add forward**, choose the outbound, and write your own address in **Forward recipients**. Save it.
8. Send a test email that matches the scope. The **Deliveries** tab of **SMTP → Outbound** shows the result.

If your server refuses the sender, set **Override From** and **Envelope From** in the outbound to an address that it accepts.

## Allowed recipients

This list is your protection against sending test mail to real people. Every delivery is checked against it. Write one pattern per line:

- An empty list allows **nobody**.
- `*@example.test` allows one domain.
- `*` allows **everyone**.

::: danger Be careful with `*`
With `*`, a relay action sends captured mail to its real recipients. If your test data contains real customers, they will get the mail.
:::

## Relay or forward

- **Relay** sends the message to its original recipients, Bcc included.
- **Forward** sends a copy only to the addresses that you list.

In both cases the message stays in Sandpost, and only allowed recipients get it.

Actions apply only to new mail. If a message matches a scope and its child, only the actions of the child run. If the child has no actions, the message is not sent. See [Scopes](./scopes.md#routing).

## Follow deliveries

You can see deliveries in the **Deliveries** tab of **SMTP → Outbound** and in the **Delivery** tab of a message.

- **Delivered** means that the SMTP server accepted the message for all recipients. It does not mean that the message reached the inbox.
- **Retrying** means that a temporary problem occurred. Sandpost makes up to 8 attempts, with longer and longer pauses.
- **Failed** means that at least one recipient failed for good. Open the delivery to see the error, fix the cause and select **Retry**. Only the recipients that failed are tried. You cannot retry a delivery whose action or outbound was deleted.

An Owner sees only the deliveries of mail that they can read.

If the connection breaks at the wrong moment, a recipient can get the same message twice.

## Passwords and encryption

Sandpost encrypts the SMTP passwords and never shows them again. The key is in the file `outbound-secret.key` in the data directory.

::: warning Back up the key with the database
Without the key, the stored passwords cannot be read. You then have to enter them again.
:::

With **STARTTLS** or **TLS**, the message is never sent without encryption. With **No encryption**, the password and the mail travel in clear text.

## Servers on a private network

By default, Sandpost refuses to connect to `localhost` and private networks. If your SMTP server is on your own network, allow these addresses and restart Sandpost:

```toml
[outbound]
allow_internal_addresses = true
```

Or set `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=true`. [All settings](../configuration/reference.md#outbound) lists the other settings, such as the number of attempts.

## What is not supported

- Sign-in with OAuth 2.0 or client certificates. Only `PLAIN` and `LOGIN` work.
- Delivery without an SMTP server of yours. Sandpost does not look up the mail server of each recipient.
- DKIM signatures.
- Messages with 8-bit content, if your server does not support `8BITMIME`.
