---
title: Inboxes, folders and search
description: Read, organize, search and delete captured mail in the web interface.
---

# Inboxes, folders and search

This page shows you how to find, sort and clean up captured mail. Your folders, flags and Trash are yours alone: moving or deleting a message does not change what other users see.

The mail sidebar contains:

| Item | What it shows |
| --- | --- |
| **Inbox** | New mail, until you move it to a folder or to Trash |
| **Address inbox** | Mail sent to one address |
| **Smart folder** | Mail that matches a saved query |
| **Folder** | Mail you put there yourself |
| **Trash** | Mail you deleted, until you empty it |

None of these give access to more mail. You only see messages that your [mail access](./users-and-roles.md#mail-access) allows.

::: info Viewers can only read
Viewers can read and search mail, check links and download messages. They cannot change flags, move or delete mail, or create folders. Opening a message does not mark it as read for them.
:::

## Create a folder or inbox

Select **+** next to **Mail** in the sidebar, then choose a type. Use the item's menu to edit or delete it later.

### Address inboxes

An address inbox shows mail sent to one address, for example `payments+test@example.test`. It uses the recipient given to the SMTP server, so it also finds Bcc mail.

Enter the complete address. Upper and lower case do not matter, and domains without a dot, such as `developer@localhost`, are allowed. You can have one inbox for each address. You can rename an inbox later, but not change its address.

You do not need an address inbox to receive mail. Sandpost accepts mail for any address, and the inbox is only a way to look at it. Deleting it keeps the messages.

### Smart folders

A smart folder shows all mail that matches a [query](./query-language.md). It updates by itself. For example, this one collects password resets from a shop:

```text
from.domain == "shop.test" and subject contains "Reset your password"
```

A smart folder also shows matching mail that you moved to a folder, but not mail in Trash. Deleting a smart folder keeps the messages.

Smart folders are personal. An Owner can select **Share with everyone** to show one to all users. Each user still sees only the mail they can read.

### Folders

A folder holds the messages you put in it. Use `/` in the name to create levels, for example `Work/Invoices`. You can create folders until you have 100, each with a different name.

When you delete a folder, messages that are not in another folder or the Inbox go to Trash. The dialog lists the [IMAP accounts](./imap-accounts.md) in Mirror mode that also show this folder.

## Move and copy messages

- **Move:** open the **Move to** menu, or drag messages from the list to the Inbox, a folder or Trash in the sidebar. A moved message leaves the place where it was, including any copies.
- **Copy:** open the **Copy to** menu. The message stays where it is and also appears in the other folder.

You can copy a message to a place only once. If it is already there, you see "This message is already in the destination folder."

You cannot move messages into a smart folder or an address inbox. They choose their messages by filter.

## Read status and flags

Opening a message marks it as read. Use **Mark as unread** to change it back. **All** and **Unread** above the list filter the messages that are loaded. The number next to the Inbox counts unread messages, up to `999+`.

The **Flags** menu has three flags: **Flagged**, **Answered** and **Draft**. They are labels only. For example, setting **Answered** does not send a reply.

You can also add your own **keywords**. In the **Flags** menu, select **Keywords**, then separate them with spaces or commas. What you enter replaces the current keywords. You can edit the keywords of one message at a time.

Read status, flags and keywords are shared with your [IMAP accounts in Mirror mode](./imap-accounts.md#mirror-and-independent).

## Work with several messages

Select messages with <Kbd>Shift</Kbd>-click for a range, or <Kbd>⌘</Kbd>-click (<Kbd>Ctrl</Kbd>-click on Windows and Linux) to add and remove one message. **Select all** then appears above the list and selects all the messages loaded in it. To include older ones, choose **Load older messages** first.

You can then move, copy, flag, mark as read or unread, trash and [check links](./link-checks.md) for the whole selection. Press <Kbd>Esc</Kbd> to clear it.

Through the API, one request can change up to 256 messages.

## Trash and deletion

Deleting a message moves it to Trash without asking. To restore it, open Trash and move the message to the Inbox or a folder.

These actions are permanent, and Sandpost asks you to confirm:

- **Delete a message in Trash** removes that message.
- **Empty Trash** removes everything in Trash.
- **Delete all emails…**, in the Inbox menu, removes every message you can read, including those in folders and in Trash. Folders and address inboxes stay, but they are empty.

Permanent deletion affects your web mailbox and your IMAP accounts in Mirror mode. Other users keep the message, and so do your IMAP accounts in Independent mode.

## Read a message

A message can have these tabs. Some appear only when they apply.

| Tab | What it shows |
| --- | --- |
| **HTML** | The formatted message. Scripts, forms and remote content are blocked |
| **Plain text** | The text version |
| **Headers** | All headers. You can copy them or download the original `.eml` file |
| **Links** | The links in the message and their [check results](./link-checks.md) |
| **Attachments** | Files to download |
| **Compatibility** | How well email clients support the HTML and CSS used |
| **Spam** | How SpamAssassin and Rspamd score the message, and which rules it triggers. See [Spam checks](./spam-checks.md) |
| **Delivery** | For Owners: what happened when the message was [relayed or forwarded](./relay-and-forwarding.md) |

Select **Details** to see the sender, the recipients, the date and the `Reply-To` address together. These come from the message headers. To find mail by the addresses given to the SMTP server, use the [envelope fields](./query-language.md#envelope-or-header) in a query.

## Search

Press <Kbd>⌘K</Kbd>, <Kbd>Ctrl+K</Kbd> or <Kbd>/</Kbd> to open the search box. Search covers all the mail you can read, in every folder, except Trash.

You can type three things:

1. **Plain text**, such as `order confirmed`. Sandpost looks for this exact phrase in the subject, body, addresses and headers. Upper and lower case do not matter.
2. **Shortcuts**, such as `from:shop.test has:attachment`. You can add plain text too.
3. **A full [query](./query-language.md)**, such as `size > 1000000`.

::: tip Words must be next to each other
`order confirmed` does not find "Your order is confirmed". To find both words anywhere, use a query: `content contains "order" and content contains "confirmed"`.
:::

### Search shortcuts

| Shortcut | What it finds |
| --- | --- |
| `from:shop.test` | Sender address contains the value, in the `From` header or the SMTP envelope |
| `to:alice@example.test` | Recipient address contains the value, including Bcc |
| `cc:qa@example.test` | Cc address contains the value |
| `subject:Invoice` | Subject contains the value. **Case matters** |
| `has:attachment` | Mail with attachments |
| `after:2026-10-01` | Mail received on or after this date |
| `before:2026-10-15` | Mail received before this date |

- Several shortcuts together must all match. There is no "or"; use a full query for that.
- Put `-` in front to exclude: `-from:noreply`.
- Use quotes for values with spaces: `subject:"Password reset"`.
- `subject:invoice` does not find "Invoice". If you are not sure about the case, search for plain text instead.
- Dates start at midnight in your time zone.
- To search for text that looks like a shortcut, put the whole search in quotes.

Shortcuts work only in the search box. Smart folders, scopes and the API need a full query.

The search is part of the page address, for example `/mail?q=invoice`. You can send the link to a colleague, who sees the results that their own access allows.

New mail is usually searchable at once. When a lot of mail arrives without a break, it can take about five seconds.

## Keyboard shortcuts

Use <Kbd>⌘</Kbd> on a Mac and <Kbd>Ctrl</Kbd> on Windows and Linux.

| Keys | Action |
| --- | --- |
| <Kbd>J</Kbd> or <Kbd>↓</Kbd> | Next message |
| <Kbd>K</Kbd> or <Kbd>↑</Kbd> | Previous message |
| <Kbd>Shift+↓</Kbd> or <Kbd>Shift+↑</Kbd> | Extend the selection, in the message list |
| <Kbd>⌘A</Kbd> or <Kbd>Ctrl+A</Kbd> | Select all loaded messages, in the message list |
| <Kbd>Delete</Kbd> or <Kbd>Backspace</Kbd> | In the message list, move to Trash. In Trash, delete permanently |
| <Kbd>Esc</Kbd> | Clear the selection |
| <Kbd>⌘K</Kbd>, <Kbd>Ctrl+K</Kbd> or <Kbd>/</Kbd> | Search |
| <Kbd>⌘B</Kbd> or <Kbd>Ctrl+B</Kbd> | Show or hide the sidebar |

If a shortcut for the message list does nothing, select a message first. Inside an open email, <Kbd>↓</Kbd> and <Kbd>↑</Kbd> scroll the email. Use <Kbd>J</Kbd> and <Kbd>K</Kbd> to change message.
