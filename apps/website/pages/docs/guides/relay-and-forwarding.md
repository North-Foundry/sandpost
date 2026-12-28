---
title: Relay and forwarding
description: Send selected captured mail to a real SMTP server, either to its original recipients or to addresses you choose.
---

# Relay and forwarding

By default, Sandpost keeps every message and delivers nothing. This page shows how an Owner can send selected mail on to a real SMTP server, for example to see a message in a real inbox.

You need two things:

- An **SMTP outbound**: the connection to a real SMTP server, with a list of the recipients it may reach.
- A **routing action** on a [scope](./scopes.md): the rule that says which mail to send through that outbound.

Only Owners can set up and see any of this.

```mermaid How a captured message is delivered
flowchart TB
  A[Captured message] --> B[Most specific scope]
  B --> C[Relay or forward action]
  C --> D[SMTP outbound and its allowlist]
  D --> E[Real SMTP server]
  class D accent
```

## A safe first setup

This setup forwards a copy of some messages to your own address. Nobody else can receive anything.

1. Go to **Administration → SMTP Outbound** and select **New outbound**.
2. In **Connection**, enter a name, the host and the port of your SMTP server, and choose the security. The usual ports are 587 for **STARTTLS**, 465 for **TLS** and 25 for **No encryption**.
3. In **Authentication**, choose the method and enter the username and password, if your server needs them.
4. In **Sender and recipients**, write only your own address in **Allowed recipients**.
5. Select **Test connection**. Sandpost connects, sets up encryption and signs in. It sends no mail.
6. Select **Create outbound**.
7. Open the scope whose mail you want to forward, and select the **Routing** tab. If you have no scope yet, [create one](./scopes.md#create-a-scope) with a narrow filter, such as `subject contains "Welcome"`.
8. Select **Add forward**, choose the outbound, and write your own address in **Forward recipients**. Save it.
9. Send a test email that matches the scope.
10. Open **Administration → SMTP Outbound → Deliveries** to see the result.

Many SMTP servers accept only senders they know. If yours refuses the message, set **Override From** and **Envelope From** in the outbound to an address the server accepts.

## Allowed recipients

The list of allowed recipients is your protection against sending test mail to real people. Every delivery is checked against it.

- Write one pattern per line, up to 100. `*` stands for any characters and `?` for one character. Upper and lower case are the same.
- An empty list allows **nobody**.
- `*@example.test` allows one domain.
- `*` alone allows **everyone**.

::: danger Be careful with `*`
With `*`, a relay action sends captured mail to its real recipients. If your test data contains real customers, they will get the mail.
:::

You cannot save a forward action to an address outside the list. A relay to such an address fails for that recipient, and the other recipients are still tried. The list is checked again at each attempt, so you can narrow it at any time.

## Relay or forward

| | **Relay** | **Forward** |
| --- | --- | --- |
| Goes to | The original recipients, Bcc included | Only the addresses you list, from 1 to 50 |
| Use it for | Letting some mail continue to its destination | Sending a copy to yourself or your team |

In both cases the allowlist applies, the message stays in Sandpost, and its content is sent as it was captured. Only the `Return-Path` header is removed, and line endings are corrected if needed.

If you set **Override From**, Sandpost replaces the `From` header and keeps the old value in `X-Original-From`. If you set **Envelope From**, it replaces the address that receives bounce messages.

## Which scope routes a message

Only the most specific matching scope routes a message. Child scopes do not inherit actions from their parent.

For example, a scope "Shop" has a child scope "Shop invoices":

- An invoice matches both. Only the actions of "Shop invoices" run. If that scope has no actions, the invoice is not sent.
- Other shop mail matches only "Shop", so the actions of "Shop" run.

If a message matches two scopes and neither is the parent of the other, the actions of both run. Who may read the message makes no difference.

Actions apply only to new mail. Mail captured before you enabled the action and its outbound is not sent.

To prevent endless loops, a message that has already passed through more than 30 servers is not sent. Its delivery appears as **Failed**.

## Follow deliveries

Each action that applies to a message creates one delivery. You can see deliveries in two places: the **Deliveries** tab of **SMTP Outbound**, and the **Delivery** tab of a message that has at least one.

| Status | Meaning |
| --- | --- |
| **Pending** | Waiting for the first attempt. |
| **Sending** | An attempt is running. |
| **Retrying** | An attempt failed for a temporary reason. Sandpost will try again. |
| **Delivered** | The server accepted the message for all recipients. |
| **Failed** | At least one recipient failed for good. |

A failed delivery can still have reached some recipients. Open it to see the state of each one and the history of the attempts.

"Delivered" means that the SMTP server accepted the message. It does not mean that the message reached the inbox.

## Retries

Sandpost retries when the problem may go away: the connection or TLS failed, or the server gave a temporary `4xx` answer. It makes up to 8 attempts. The first pause is 60 seconds, and each later pause doubles, up to one hour.

Sandpost does not retry a permanent `5xx` answer, a recipient outside the allowlist or a wrong configuration.

To try a failed delivery again, fix the cause and select **Retry**. Only the recipients that failed are tried.

If you disable or delete an outbound or an action, its waiting deliveries fail. You cannot delete an outbound while an action uses it.

### Duplicates

A recipient can get the same message twice. This happens when the server accepts the message but the connection breaks, or Sandpost stops, before the answer is stored. Sandpost then sends it again, because losing the message would be worse.

## Passwords and encryption

Sandpost encrypts SMTP passwords before it stores them. It never shows a password again, not even to Owners.

The key is in a separate file, `outbound-secret.key` in the data directory. Sandpost creates it when it is missing.

::: warning Back up the key with the database
Without the key, the stored passwords cannot be read. You then have to enter them again.
:::

With **STARTTLS** or **TLS**, the message is never sent without encryption. The server's certificate is checked unless you turn off **Verify the TLS certificate**. With **No encryption**, the password and the mail cross the network in clear text.

## Servers on a private network

By default, Sandpost refuses to connect to `localhost`, private networks and other addresses that are not public. If your SMTP server is on your own network, allow them:

```toml
[outbound]
allow_internal_addresses = true
```

Or set `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES=true`. Restart Sandpost after the change.

## Settings

These keys are in the `[outbound]` section. Each has an environment variable with the same name in capitals, such as `SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS`.

| Key | Default | Meaning |
| --- | --- | --- |
| `allow_internal_addresses` | `false` | Allow servers on addresses that are not public. |
| `concurrent_deliveries` | `4` | Deliveries that run at the same time, from 1 to 64. |
| `maximum_attempts` | `8` | Attempts before Sandpost gives up, from 1 to 100. |
| `retry_delay_seconds` | `60` | First pause between attempts, from 1 to 86400. |
| `secret_key_file` | `outbound-secret.key` | File with the encryption key. A relative path starts at the data directory. |

## Limitations

- Sign-in works with `PLAIN` and `LOGIN` only. OAuth 2.0 and client certificates are not supported.
- Sandpost always sends through the server you configure. It does not look up the mail server of each recipient.
- It does not sign messages with DKIM, request delivery reports or support `SMTPUTF8` addresses.
- The newest 10,000 finished deliveries are kept.

You can automate all of this with the [HTTP API](../reference/http-api.md#smtp-outbound-and-routing). An outbound created with the API is disabled unless you send `"enabled": true`.
