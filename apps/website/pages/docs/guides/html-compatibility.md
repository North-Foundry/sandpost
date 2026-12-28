---
title: HTML compatibility
description: See which email clients support the HTML and CSS in a captured message, and which ones may show it differently.
---

# HTML compatibility

The **Compatibility** tab tells you which email clients support the HTML and CSS that a message uses. Use it to find problems before you test in real clients.

Sandpost compares the message with data from [Can I email](https://www.caniemail.com), a public list of what each email client supports. The data is built into Sandpost, so nothing is sent or downloaded.

::: info This is not a preview
Sandpost does not render the message in each client. A client can still have bugs that the data does not list.
:::

## Read the result

Open an email that has HTML and select the **Compatibility** tab. The headline, such as **Works in 14 of 16 clients**, counts the clients that show the message without problems.

By default you see the main clients: Apple Mail, Gmail, Outlook, Yahoo! Mail and Samsung Email. You can include all the clients, or choose the platforms.

Below the headline, look at **Problems** first, then at **Differences**. Select a feature to see where the message uses it and which clients do not support it.

## Problems and differences

- A **problem** can break the message. For example, a layout built with `display: flex` breaks in a client that ignores it.
- A **difference** only changes how the message looks or behaves. For example, a client shows square corners in place of rounded ones, or ignores the dark mode styles.

**Weighted by usage** gives more weight to the features that the message uses most. Use it to compare two versions of the same message.

## Limits

- HTML larger than 4 MiB is not checked.
- Linked stylesheets are never downloaded, so their CSS is not checked.

To run the check from a script, use the [HTTP API](../reference/http-api.md#html-compatibility).
