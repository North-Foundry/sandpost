---
title: Scopes
description: Use scopes to decide which captured mail each user can read.
---

# Scopes

This page shows you how to give each person access to only part of the captured mail. A **scope** is a named filter. When you assign a scope to a user with **Scoped** [mail access](./users-and-roles.md#mail-access), they can read the mail that matches it.

Scopes form a tree. A child scope also applies the filters of all its parents.

## Create a scope

Only Owners can manage scopes.

1. Open **Administration → Scopes** (`/admin/scopes`).
2. In the **Scope tree** card, select **Root**. On a new instance, select **Create the first scope**.
3. In the **General** tab, enter a name. You can also add a description and choose a **Parent**.
4. In the **Filter** tab, write a filter in the [query language](./query-language.md). For example, this one matches mail sent to one domain:

   ```text
   envelope.to.domain == "acme.test"
   ```

5. Check the **Preview**. It shows recent captured messages that match, limited to mail you can read yourself.
6. Select **Create scope**.
7. Open the **Users** tab and select **Add a user**.

An empty filter matches every message the parent allows. In a root scope, this means all mail. Sandpost refuses to save a filter that is not valid.

Changes in **General** and **Filter** apply when you save them. Changes in **Users** and **Routing** apply immediately.

## How access is decided

A message matches a scope when it matches the scope's own filter **and** the filter of every parent. A child scope can only narrow its parent.

A user can have several scopes, even in different branches. They can read a message when **at least one** of those scopes matches. In other words, scopes add up.

- A Scoped user with no assigned scopes reads nothing.
- Scopes have no effect on users with **All mail** access. The **Users** tab marks them with "Reads all mail".
- Owners with **Scoped** access follow their scopes like everyone else.
- A [personal filter](./users-and-roles.md#personal-filters), if set, narrows the result further.

Changes apply to mail that is already captured, as well as new mail. They take effect on the next request, in the web interface, in the API and over IMAP.

## Example: one instance for several clients

An agency shares one Sandpost instance between projects. Each client's staging applications send to that client's test domain. Some of them also set an `X-Environment` header.

| Scope | Parent | Filter | What it matches |
| --- | --- | --- | --- |
| Acme | | `envelope.to.domain == "acme.test"` | All mail to `acme.test` |
| Acme staging | Acme | `header["x-environment"] == "staging"` | Mail to `acme.test` with `X-Environment: staging` |
| Globex | | `envelope.to.domain == "globex.test"` | All mail to `globex.test` |

```mermaid The example scope tree. Solid arrows go from a parent to its child scope. Dotted lines connect people to their assigned scope
flowchart TB
  acme["Acme<br/>envelope.to.domain == #quot;acme.test#quot;"]
  globex["Globex<br/>envelope.to.domain == #quot;globex.test#quot;"]
  staging["Acme staging<br/>adds header[#quot;x-environment#quot;] == #quot;staging#quot;"]
  lead(["Project lead"])
  contractor(["Contractor"])
  team(["Globex team"])
  acme --> staging
  acme -.- lead
  staging -.- contractor
  globex -.- team
  class acme,globex,staging accent
```

The project lead reads all Acme mail. The contractor reads only Acme's staging mail. The Globex team reads only Globex mail. The sending applications do not need to know that scopes exist.

## Change the tree

Select a scope in the tree, then open its actions menu (**…**):

- **New child scope** creates a scope below it.
- **Move up** and **Move down** change the order among scopes with the same parent. The order does not affect access.
- **Delete** removes the scope. You must delete or move its child scopes first.

To move a scope to another place in the tree, change its **Parent** in the **General** tab.

## Routing

The **Routing** tab sends matching mail on to a real SMTP server. Only Owners can set it up, and nothing is delivered unless they do. See [Relay and forwarding](./relay-and-forwarding.md).

Routing chooses scopes differently from access:

- **Access** uses every scope assigned to the user.
- **Routing** uses only the most specific scope that matches the message. If a parent and its child both match, only the child's routing actions run. The child does not inherit actions from its parent.
- If scopes in separate branches match, the actions of each branch run.

Routing never lets anyone read more mail, and assigning users does not change what is routed.

## Depth limit

By default the tree can have three levels: root scopes (depth 0), children (depth 1) and grandchildren (depth 2). To allow more, set `max_scope_depth` in the configuration file and restart Sandpost:

```toml
[sandpost]
max_scope_depth = 4
```

Sandpost does not start if existing scopes are deeper than the limit. It never deletes or moves scopes to make them fit.

## What scopes are not

- [Smart folders and address inboxes](./views-and-search.md) organize mail you can already read. They do not give access.
- [SMTP accesses](./smtp-access.md) let applications send mail to Sandpost. You cannot filter by the access that was used. Filter by recipient, sender or a header instead.
