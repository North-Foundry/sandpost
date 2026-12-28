---
title: Scopes
description: Use scopes to decide which captured mail each user can read.
---

# Scopes

A scope is a named filter that gives a person access to only part of the captured mail. When you assign a scope to a user with **Scoped** [mail access](./users-and-roles.md#mail-access), they can read the mail that matches it.

## Create a scope

Only Owners can manage scopes.

1. Open **Administration → Scopes**.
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

## How access is decided

- Scopes form a tree. A message matches a scope when it matches its filter **and** the filters of all its parents. So a child scope can only narrow its parent.
- A user can have several scopes. They can read a message when **at least one** of them matches.
- A **Scoped** user without scopes reads nothing.
- Scopes have no effect on users with **All mail** access.

Changes take effect immediately, also for mail that is already captured. If a user can no longer read an email, their public link to it is deleted.

## Example: one instance for several clients

An agency shares one Sandpost instance between projects. Each client has a test domain, and some applications also set an `X-Environment` header.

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

The project lead reads all Acme mail. The contractor reads only Acme's staging mail. The Globex team reads only Globex mail.

## Change the tree

Select a scope in the tree, then open its actions menu (**…**):

- **New child scope** creates a scope below it.
- **Delete** removes the scope. Delete or move its child scopes first.

To move a scope to another place in the tree, change its **Parent** in the **General** tab.

## Routing

The **Routing** tab sends matching mail on to a real SMTP server. Only Owners can set it up, and nothing is delivered unless they do. See [Relay and forwarding](./relay-and-forwarding.md).

Routing uses only the most specific scope that matches the message. If a parent and its child both match, only the actions of the child run. If scopes in separate branches match, the actions of each branch run.

Routing never lets anyone read more mail.

## Depth limit

By default the tree can have three levels. To allow more, set `max_scope_depth` in the configuration file and restart Sandpost:

```toml
[sandpost]
max_scope_depth = 4
```

Sandpost does not start if existing scopes are deeper than the limit.
