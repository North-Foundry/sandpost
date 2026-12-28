---
title: Users and roles
description: Create Sandpost accounts, choose a role for each person and decide which mail they can read.
---

# Users and roles

Two settings decide what a person can do in Sandpost. The **role** decides which actions they can take. The **mail access** decides which captured emails they can read.

Only Owners can manage users.

## Create a user

1. Open **Administration → Users** and select **New user**.
2. In the **Account** tab, enter a name, an email address and a password of at least 12 characters. Choose a role.
3. In the **Mail access** tab, choose **All mail** or **Scoped**. For **Scoped**, select one or more scopes.
4. Select **New user** to save. Then give the person their password through a secure channel.

Sandpost does not send invitations or password resets. If someone forgets their password, an Owner sets a new one.

## Roles

- **Viewer:** reads and searches mail, and checks links. A Viewer cannot change anything.
- **Member:** also organizes mail, and creates their own folders, [IMAP accounts](./imap-accounts.md) and [Personas](./personas.md). A Member can share an email with a public link.
- **Owner:** also manages the whole instance: users, [scopes](./scopes.md), [SMTP accesses](./smtp-access.md), [relay and forwarding](./relay-and-forwarding.md), [spam engines](./spam-checks.md) and logs.

There can be several Owners. You cannot delete or demote the last one.

## Mail access

- **All mail:** the user can read every captured email.
- **Scoped:** the user can read only the mail that matches at least one of their [scopes](./scopes.md). Without a scope, they read nothing.

New users are **Members** with **Scoped** access. The first Owner has **All mail**.

Mail access applies to Owners too: an Owner with **Scoped** access does not see all mail. Folders, smart folders and searches never give access to more mail.

## Edit or delete a user

Open the user's row menu and select **Edit**. You can change everything except the email address. Changing the name, password, role or mail access signs the user out. Changing only the scopes does not. A new password also deletes their [MCP access tokens](./mcp.md).

**Delete** removes the account and its personal data, such as folders, IMAP accounts, Personas and public links. Other users keep the mail that they can read.

## Personal filters

A personal filter is a [query](./query-language.md) that limits one user further. An Owner can set it only through the [HTTP API](../reference/http-api.md#users), with the field `personal_filter`. An empty string removes it.

::: warning Check the filter first
Sandpost does not check a personal filter when you save it. If the query is not valid, the user gets an error instead of their mail. [Validate the query](./query-language.md#validate-a-query) first.
:::
