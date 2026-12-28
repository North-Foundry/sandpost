---
title: Link checks
description: Check every link in a captured email from the Sandpost server and see which ones are broken.
---

# Link checks

A link check requests every HTTP and HTTPS link in an email and tells you which ones work. The Sandpost server sends the requests and stores the results with the message, so everyone who can read the email sees them.

Opening an email never starts a check. You start it yourself.

::: warning A check really visits the links
If a link can be used only once, such as a sign-in link, the check may use it up. The same is true for links that confirm or unsubscribe as soon as they are requested.
:::

## Run a check

1. Open an email that contains links.
2. Select **Check links** in the bar below the HTML preview, or in the **Links** tab. While the check runs, the button shows **Checking links…**. You can keep reading other mail.
3. When it finishes, the bar shows a short summary, such as `7 links · 3 problems`. Problems are links that are broken, returned a server error or could not be reached.
4. Select the summary to open the list of links, with the most serious results first.

Each link in the list has a colored dot and its HTTP status or the reason it failed. Green is healthy. Red is a broken link or a server error. Yellow is a failed or inconclusive check.

**Check again** repeats the check. The old results stay visible until the new ones are ready. **View details** opens the **Links** tab.

## See every detail

The **Links** tab lists all links in the email, checked or not. It appears only when the email has at least one HTTP or HTTPS link.

After a check, each link shows its result, the HTTP response, what the result means, where redirects led, the error if there was one, and when it was checked.

You can also hover over a link in the HTML preview, or move keyboard focus to it, to see its result. Links without a stored result show nothing. Sandpost does not change how the email looks.

## Check several emails

Select the emails in the message list, then choose **Check links**. The results appear when you open each email.

## What the results mean

| Result | Meaning |
| --- | --- |
| **Healthy link** | The final response was successful (`2xx`), possibly after redirects. |
| **Broken link** | The server answered with a client error, such as `404 Not Found` or `410 Gone`. |
| **Server error** | The server answered with a `5xx` error. |
| **Check failed** | There was no usable answer. The host was not found, the connection or TLS failed, the request timed out, or the redirects were invalid, looped or were too many. |
| **Inconclusive** | The answer does not tell whether the link works. Examples are `401`, `403`, `407` and `429`, which servers often send to automated requests, and private addresses that Sandpost does not request. |

## How links are checked

- Links come from `<a href>` and `<area href>` in the HTML body, and from full URLs in the plain-text body.
- Each distinct URL is checked once. The part after `#` is ignored.
- Up to 200 links per email are checked. URLs longer than 2048 bytes are skipped.
- Sandpost sends a `HEAD` request first. If the answer is an error, it tries `GET`. It does not download the response body.
- Up to 10 redirects are followed. Each link has 25 seconds in total.
- HTTPS certificates are checked against the certificates trusted by the server's operating system.
- Only one check runs per email at a time. If you ask again while it runs, you join the same check.

Results are kept until the next check replaces them. If the server restarts during a check, that check is lost, but earlier results remain.

## Local and private addresses

By default, Sandpost does not request `localhost`, private networks, link-local addresses or other addresses that are not public. These links are reported as **Inconclusive**. The same rule applies when a public link redirects to a private address. Without it, a captured email could make the server probe your internal network.

If you work alone on your machine and your emails link to local applications, allow these addresses:

```toml
[link_check]
allow_internal_addresses = true
```

Or set `SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES=true`. Restart Sandpost after the change.

::: danger Do not allow this on a shared server
Anyone who can send mail to the server could then make it send requests to your internal network.
:::

## Who can run checks

Every signed-in user can check the messages they can read, including Viewers. The [HTTP API](../reference/http-api.md#link-checks) offers the same operations.
