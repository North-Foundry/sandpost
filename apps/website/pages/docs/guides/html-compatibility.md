---
title: HTML compatibility
description: See which email clients support the HTML and CSS in a captured message, and which ones may show it differently.
---

# HTML compatibility

The **Compatibility** tab tells you which email clients support the HTML and CSS that a message uses. Use it to find problems before you test in real clients.

Sandpost compares the message with data from [Can I email](https://www.caniemail.com), a public list of what each email client supports. The data is built into Sandpost. Nothing is sent or downloaded when you open the tab. The date of the data is shown at the bottom of the tab.

::: info This is not a preview
Sandpost does not render the message in each client. It looks up the features that the message uses. A client can still have bugs that the data does not list.
:::

## Read the result

1. Open an email and select the **Compatibility** tab. The message needs its own HTML part.
2. Read the headline, such as **Works in 14 of 16 clients**.
3. Look at **Problems** first, then at **Differences**.

Each client is in one of four groups:

| Group | Meaning |
| --- | --- |
| identical | The client supports everything the message uses. |
| with differences | The message works, but something looks or behaves differently. |
| with problems | The client does not support something that the layout or content depends on. |
| untested | The data does not say enough about this client. |

A client counts as "works" when it is identical or has only differences.

## Problems and differences

A **problem** is a feature that the message depends on and that a client does not support. For example, a layout built with `display: flex` breaks in a client that ignores it.

A **difference** is less serious. There are two cases:

- The client supports the feature only in part.
- The client ignores a feature that can be missing without breaking the message. Examples are media queries, dark mode, hover styles, animations, rounded corners, shadows and accessibility attributes.

CSS inside `@media` or `:hover` belongs to the second case, because the message keeps its basic style without it.

Select a feature to see where the message uses it, which clients do not support it, notes from the data and a link to its Can I email page.

Two more sections complete the list. **Fully supported** contains the features that every selected client supports, as far as the data says. **Not counted in the score** contains things that nearly every message has, such as `<body>`, the doctype, comments, `<style>` and `<link>`.

## Choose the clients

**Main clients** is the default. It includes Apple Mail, Gmail, Outlook, Yahoo! Mail and Samsung Email. **All clients** includes every client in the data.

You can also choose the platforms: **Desktop**, **Webmail**, **iOS** and **Android**.

By default, only the latest tested version of each client counts. **Include older versions** uses the worst result among all tested versions.

Your choice is remembered in the browser. The headline, the lists and the score all follow it.

## The score

The line **Weighted by usage** shows three percentages: supported, partial and unsupported.

For each feature, Sandpost multiplies two numbers: the share of clients that do not support it, and the share of the message's elements that use it. A feature used once in a long message therefore weighs less than one used everywhere. The feature with the highest result gives the unsupported percentage. The partial percentage is calculated in the same way, and the rest is supported.

Use the score to compare two versions of the same message. Use the **Problems** list to decide what to fix.

## Limits

- HTML larger than 4 MiB is not checked.
- Linked stylesheets are never downloaded, so their CSS is not checked. The tab says how many there are.
- Some CSS selectors cannot be matched against the message. The tab marks a feature when only such selectors use it.

Everyone who can read a message can open the tab. The [HTTP API](../reference/http-api.md#html-compatibility) returns the same data for all clients.
