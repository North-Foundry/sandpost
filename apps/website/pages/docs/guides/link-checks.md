---
title: Link checks
description: Check every link in a captured email from the Sandpost server and see which ones are broken.
---

# Link checks

A link check requests every HTTP and HTTPS link in an email and tells you which ones work. The Sandpost server sends the requests. Everyone who can read the email sees the results.

::: warning A check really visits the links
If a link can be used only once, such as a sign-in link, the check may use it up. The same is true for links that confirm or unsubscribe as soon as they are requested. For this reason, a check never starts by itself.
:::

## Run a check

1. Open an email that contains links.
2. Select **Check links** in the bar below the HTML preview, or in the **Links** tab.
3. When the check finishes, the bar shows a summary, such as `7 links · 3 problems`. Select it to see the list of links.

The **Links** tab shows more about each link, such as the HTTP response, where redirects led and the error.

To check several emails, select them in the message list, then choose **Check links**. The results appear when you open each email.

## What the results mean

- **Healthy link:** the page answered normally, possibly after redirects.
- **Broken link:** the server answered with an error such as `404 Not Found`.
- **Server error:** the server answered with a `5xx` error.
- **Check failed:** there was no usable answer. For example, the host was not found, the request timed out or the redirects never ended.
- **Inconclusive:** the answer does not tell whether the link works. For example, the page needs a sign-in (`401`, `403`), or the address is private.

## Local and private addresses

By default, Sandpost does not request `localhost` or addresses of private networks. If your emails link to applications on your own computer, allow these addresses and restart Sandpost:

```toml
[link_check]
allow_internal_addresses = true
```

Or set `SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES=true`.

::: danger Do not allow this on a shared server
A captured email could then make the server send requests to your internal network.
:::

## Limits

- A check covers up to 200 links per email.
- It follows up to 10 redirects and spends up to 25 seconds on each link.

To run checks from a script, use the [HTTP API](../reference/http-api.md#link-checks).
