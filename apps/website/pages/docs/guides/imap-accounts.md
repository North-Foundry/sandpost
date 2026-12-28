---
title: IMAP accounts
description: Read captured mail in Apple Mail, Thunderbird or another mail client.
---

# IMAP accounts

This page shows you how to read captured mail in a normal mail client. You create an **IMAP account** in Sandpost, then enter its details in the client.

An IMAP account belongs to one user. It never shows more mail than that user can read in the web interface.

## Create an account

Owners and Members can create IMAP accounts.

1. Open **Administration → IMAP** (`/imap`).
2. Select **Create IMAP account**.
3. Enter a **Name**, such as "Thunderbird on laptop". You can also choose a **Username**. If you leave it empty, Sandpost creates one from the name.
4. Choose a mode. Keep **Mirror** if you want the client to match the web interface. See [Mirror and Independent](#mirror-and-independent).
5. Save the username and password, then select **I have saved my credentials** and **Done**.

::: warning The password is shown only once
If you lose it, generate a new one with **Regenerate password…**.
:::

Each user can have up to 25 IMAP accounts, for example one for each mail client. Nobody else can see or manage your accounts, not even an Owner.

Viewers cannot create or change accounts. If they already have one, they can still sign in and read.

## Connect a mail client

Open the account and select the **Connection** tab. It shows the values to use and has **Setup instructions** for common clients. These are the default values:

| Setting | Value |
| --- | --- |
| Server | `127.0.0.1` |
| Port | `1143` |
| Connection security | None |
| Authentication | Normal password |

**Apple Mail:** add an account of type IMAP. In its **Server Settings**, turn off **Automatically manage connection settings**, set the port and turn off **Use TLS/SSL**.

**Thunderbird:** choose **Configure manually**. Set the connection security to **None** and the authentication to **Normal password**.

If your server uses TLS, choose **SSL/TLS** or **STARTTLS** as shown in the **Connection** tab. If its certificate is self-signed, you must trust it on your computer first.

The client may ask for an outgoing (SMTP) server. You do not need one to read mail.

If the page says that IMAP is disabled, see [IMAP listener](../configuration/imap.md).

### Connect from a script

This example uses only Python's standard library. It lists the mailboxes and the messages in the Inbox:

```bash
export IMAP_USERNAME='thunderbird-on-laptop-f48846'
export IMAP_PASSWORD='paste-the-generated-password'

python3 - <<'PYIMAP'
import imaplib
import os

with imaplib.IMAP4('127.0.0.1', 1143) as imap:
    imap.login(os.environ['IMAP_USERNAME'], os.environ['IMAP_PASSWORD'])
    for mailbox in imap.list()[1]:
        print(mailbox.decode())
    imap.select('INBOX', readonly=True)
    print('Messages:', imap.search(None, 'ALL')[1])
PYIMAP
```

## Mirror and Independent

| | Mirror | Independent |
| --- | --- | --- |
| Folders and Trash | Same as the web interface | Its own |
| Read status and flags | Same as the web interface | Its own |
| Smart folders | Your smart folders and address inboxes from the web interface | Its own, created in the account's **Mailboxes** tab |
| Deleting a message | Also deletes it in the web interface and in your other Mirror accounts | Affects only this account |

Use **Mirror** when the client is another way to see the same mailbox. If you move a message in one place, it moves in the other.

Use **Independent** when the client must not disturb your web mailbox, for example in a test that deletes mail. The account starts with a copy of your folders, flags and mail from the moment you create it. After that, new mail arrives in both places, but changes stay separate. It does not copy your smart folders.

You can change the mode later in the **General** tab. Sandpost keeps the state of both modes. Connected clients are disconnected, and they download the mailboxes again when they reconnect.

## What the client shows

| Mailbox | Content |
| --- | --- |
| `INBOX` | New mail, until you move it to a folder or to Trash |
| `Trash` | Deleted mail |
| Folders | Your folders. A `/` in the name creates levels |
| Smart mailboxes | Smart folders and address inboxes |

You can create, rename and delete folders from the client. In Mirror mode, they change in the web interface too.

Smart mailboxes choose their messages by filter, so you can only mark messages as read or unread there, or copy them to a folder. You cannot move or delete them, or set other flags. A `/` in a smart folder's name appears as `-`.

## Delete mail in a client

Most clients first mark a message as deleted, then remove it. IMAP calls the second step "expunge". In Sandpost:

- If the message is also in another folder, only this copy is removed.
- If this is the last copy, the message goes to Trash.
- If the message is in Trash, it is deleted permanently.

In Mirror mode this also changes your web mailbox. Other users always keep their mail.

## When your access changes

Sandpost checks the user's role and [mail access](./users-and-roles.md#mail-access) on every command. If you lose access to some mail, it disappears from the client. If you get access again, the client sees it as new messages.

## Manage accounts

Use the row menu on the **IMAP Accounts** page:

| Action | Effect |
| --- | --- |
| **Edit** | Change the name or the mode, see the connection details and mailboxes |
| **Regenerate password…** | Creates a new password and shows it once. The old one stops working and connected clients are signed out |
| **Disable** | Signs clients out and refuses new sign-ins until you select **Enable** |
| **Restore hidden messages…** | Brings back messages that were hidden from this account by older deletions. It does not restore permanently deleted mail |
| **Delete…** | Removes the account and everything stored for its Independent mode. Your web mailbox does not change |

## Limits

- All users together can have 64 IMAP connections open at the same time. One mail client can open more than one. To change this number, set [`SANDPOST_IMAP_MAX_CONNECTIONS`](../configuration/imap.md#settings).
- Clients cannot save new messages to Sandpost, such as drafts or mail from another account. The server replies `NO [CANNOT]`.
- When you send a message through Sandpost, the client also saves a copy. Sandpost accepts the copy but does not keep it, because it already captured the message. The sent folder stays empty.
- You can add smart folders to an Independent account until it has 100 folders. Its normal folders count too.
- After three failed sign-ins, the connection closes. After many failures, Sandpost refuses sign-ins for a while. See [Failed sign-ins](../configuration/imap.md#failed-sign-ins).
- Clients cannot read a message that contains a NUL byte (a byte with the value 0), not even its subject or sender. Read it in the web interface.
- `CONDSTORE`, `QRESYNC`, `LIST-EXTENDED` and IMAP4rev2 are not supported.
