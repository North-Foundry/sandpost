---
title: Personas
description: Create virtual recipients that open emails, load tracking pixels and click links on their own.
---

# Personas

A Persona is a virtual recipient with its own email address. When mail arrives for that address, Sandpost runs the Persona's script. The script can wait, open the email, load its images and click links.

Use Personas to test sign-up confirmations, open and click tracking, or unsubscribe links without a real inbox.

## Create a Persona

1. In the sidebar, select **New persona**, or the **+** next to **Personas**.
2. In **General**, enter a name and an email address. The address must be unique in Sandpost, but it does not need to exist anywhere else.
3. In **Script**, write what the Persona does. For example:

   ```text
   wait 5s;
   open;
   click link(text: "Confirm*");
   ```

4. Select **Create persona**.
5. Send an email to the Persona's address.

Select the Persona in the sidebar to see its mail. **Activity** shows what it did with each email: the images it loaded, the link it clicked, the response and any error.

Owners and Members can create up to 50 Personas each. Viewers cannot create them.

## Write a script

Statements run in order and end with `;`:

- `wait 5s;` pauses. The units are `ms`, `s` and `m`.
- `open;` opens the email, loads its remote images, including tracking pixels, and marks it as read for you.
- `click link(…);` follows the first link that matches.
- `if (…) { … } else { … }` runs statements only when a [query](./query-language.md) matches the email.

### Choose a link

Find a link by its text, its URL or a CSS selector:

```text
click link(text: "Confirm*");
click link(href: "*unsubscribe*");
click link("a.verify");
```

In `text` and `href`, `*` stands for any characters. Without it, the whole text must match: `"Confirm"` does not find "Confirm address".

### Use conditions

```text
open;

if (subject contains "Verify") {
    wait 2s;
    click link("a.verify");
} else if (from.domain == "example.test") {
    click link(text: "Confirm*");
} else {
    click link(href: "*unsubscribe*");
}
```

### When a step fails

If no link matches, or the server of the link does not answer, the run fails and the rest of the script does not run. An answer such as `404` is not a failure. An image that cannot be loaded does not stop the script.

## Which mail starts a run

A Persona acts only on new mail, while it is enabled, and only on mail that you can read. See [Scopes](./scopes.md).

What counts is the address that the application really sent to, so Bcc works too. An address that appears only in the `To` header does not start a run.

## What a Persona can test

- **Open tracking:** `open;` loads the tracking pixel, even if it is invisible. Your tracking service receives the request and can count the email as opened.
- **Click tracking:** `click` follows the link and its redirects, so a tracking link registers the click before it leads to the final page.
- **Confirmation and unsubscribe links:** these work when opening the link is enough.

Requests come from the Sandpost server. A Persona is not a browser: it does not run JavaScript, submit forms or keep cookies. It also does not load images that are set in CSS, such as `background-image`.

## Local and private addresses

By default, a Persona cannot reach `localhost` or addresses of private networks. If your emails link to applications on your own computer, allow these addresses and restart Sandpost:

```toml
[personas]
allow_internal_addresses = true
```

Or set `SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES=true`.

::: danger Do not allow this on a shared server
A captured email could then make the server send requests to your internal network.
:::

## Limits

One `wait` can last up to 10 minutes, and a whole run up to 30 minutes. See [Limits and status](../reference/limits.md#personas) for the others.
