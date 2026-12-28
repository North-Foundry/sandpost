---
title: Users and roles
description: Create Sandpost accounts, choose a role for each person and decide which mail they can read.
---

# Users and roles

This page shows you how to add people to Sandpost and control what each person can do. Two settings matter. The **role** decides which actions a person can take. The **mail access** decides which captured messages they can read.

## Create a user

Only Owners can manage users.

1. Open **Administration → Users** (`/admin/users`).
2. Select **New user**.
3. In the **Account** tab, enter a name, an email address and a password of at least 12 characters. Choose a role.
4. In the **Mail access** tab, choose **All mail** or **Scoped**. For **Scoped**, select one or more scopes.
5. Select **New user** at the bottom of the dialog to save. Then give the person their email address and password through a secure channel.

New users start as **Member** with **Scoped** mail access. A Scoped user without assigned scopes reads no mail.

::: info No email invitations
Sandpost does not email invitations or password resets. If someone forgets their password, an Owner sets a new one.
:::

## Roles

| Action | Owner | Member | Viewer |
| --- | :---: | :---: | :---: |
| Read and search mail allowed by their mail access | ✓ | ✓ | ✓ |
| [Check links](./link-checks.md) in one or more messages | ✓ | ✓ | ✓ |
| Mark mail as read or unread, change flags | ✓ | ✓ | |
| Move, copy, trash or delete mail | ✓ | ✓ | |
| Manage personal address inboxes, smart folders and folders | ✓ | ✓ | |
| Create and manage personal [IMAP accounts](./imap-accounts.md) | ✓ | ✓ | |
| Create and edit their own [Personas](./personas.md) | ✓ | ✓ | |
| Share an email with a public link | ✓ | ✓ | |
| Share smart folders with everyone | ✓ | | |
| Manage users, [scopes](./scopes.md) and assignments | ✓ | | |
| Manage [SMTP accesses](./smtp-access.md) | ✓ | | |
| Set up [relay and forwarding](./relay-and-forwarding.md) and see deliveries | ✓ | | |
| Manage spam engines and read the logs | ✓ | | |
| Check or rebuild the search index over HTTP | ✓ | | |

- An **Owner** manages the whole instance. The role alone does not let an Owner read every message: mail access applies to Owners too.
- A **Member** works with mail and manages their own folders, IMAP accounts and Personas.
- A **Viewer** only reads. Opening a message does not mark it as read. A Viewer can still sign in with an IMAP account they already have, but only to read.

An instance can have several Owners. Sandpost always keeps at least one: you cannot delete or demote the last Owner.

## Mail access

| Mail access | What the user can read |
| --- | --- |
| **All mail** | Every captured message |
| **Scoped** | Only mail that matches at least one assigned [scope](./scopes.md), including the filters of its parent scopes |

The first Owner, created during setup, has **All mail** access.

If you switch a user from **Scoped** to **All mail**, Sandpost keeps their scope assignments. They apply again if you switch back.

Folders, smart folders and searches only narrow what a user sees. They never give access to more mail.

## Edit a user

Open the user's row menu and select **Edit**. You can change the name, password, role and mail access. You cannot change the email address.

Saving changes to the name, password, role or mail access ends all the user's sessions, and they must sign in again. This includes you, if you edit your own account. Their IMAP accounts keep working, with their own passwords. Changing only the assigned scopes takes effect immediately and does not sign anyone out.

## Delete a user

Open the row menu and select **Delete**, then confirm with **Delete user**. This removes the account, its sessions and its personal data, such as folders and IMAP accounts. Mail that other users can read stays available to them.

You cannot delete your own account in the web interface.

## Personal filters

A personal filter is a [query](./query-language.md) that limits one user further, on top of their mail access. It applies to every role and can never give more access.

Only Owners can set it, and only through the [HTTP API](../reference/http-api.md): send `personal_filter` when you create or update a user. To remove a filter, send an empty string. Sending `null` leaves the current filter unchanged.

::: warning Check the filter first
Sandpost does not check a personal filter when you save it. If the query is not valid, the user gets an error instead of their mail. Test it first with [`/api/v1/query/validate`](./query-language.md#validate-a-query).
:::

## Sessions

A normal session lasts up to 24 hours and ends when Sandpost restarts. If the user selects **Remember me** at sign-in, the session survives restarts. See [Sessions](../configuration/http.md#sessions).

A session of either kind also ends when the user signs out of it, when an Owner saves changes to the account, or when the account is deleted.
