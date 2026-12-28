---
title: Personas
description: Create virtual recipients that open emails, load tracking pixels and click links on their own.
---

# Personas

A Persona is a virtual recipient with its own email address. When mail arrives for that address, Sandpost runs the Persona's script. The script can wait, open the email, load its images and click links.

Use Personas to test sign-up confirmations, open and click tracking, or unsubscribe links without a real inbox.

## Create a Persona

1. In the sidebar, select **New persona**, or the **+** next to **Personas**.
2. In **General**, enter a name and an email address. You can also choose an icon.
3. In **Script**, write what the Persona does. For example:

   ```text
   wait 5s;
   open;
   click link(text: "Confirm*");
   ```

4. Select **Create persona**.
5. Send an email to the Persona's address.

The address must be unique in the whole Sandpost instance. It does not need to exist anywhere else. Owners and Members can create Personas, up to 50 each. Viewers cannot.

Select the Persona in the sidebar to see its mail.

## See what happened

**Activity** lists the Persona's runs. Each run shows its steps, the images it loaded, the link it clicked, the HTTP response and any error.

**Edit** changes the Persona. Its menu also lets you copy the address, enable, disable or delete it. Deleting a Persona deletes its runs but keeps its emails.

## Write a script

```text
wait 5s;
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

Statements end with `;` and run in order. `//` and `/* */` start comments. There are no variables or loops.

| Statement | What it does |
| --- | --- |
| `open;` | Opens the email and loads its remote images, including tracking pixels. |
| `wait 500ms;` `wait 5s;` `wait 2m;` | Pauses before the next statement. |
| `click link("a.verify");` | Follows the first link that matches a CSS selector. |
| `click link(text: "Confirm*");` | Follows the first link with this visible text. Upper and lower case are the same. |
| `click link(href: "*unsubscribe*");` | Follows the first link with this URL. Upper and lower case are different. |
| `if (…) { … } else if (…) { … } else { … }` | Runs statements only when a [query](./query-language.md) matches the email. |

In `text` and `href`, `*` stands for any characters and `?` for one character. The pattern must match the whole text or URL, so `"Confirm"` does not match "Confirm address".

The editor checks the script while you type and marks the first problem. You cannot save an invalid script.

### When a step fails

- `open` does not fail when an image cannot be loaded. The run shows the error for that image.
- `click` fails the run when no link matches, when the link cannot be requested, or when the server does not answer. For example, a relative link such as `/confirm` cannot be requested if the email has no `<base href>`. Any HTTP response counts as an answer, including `404`.

After a failed step, the rest of the script does not run.

### Opened mail is marked as read

`open` marks the email as read for the Persona's owner. Other users are not affected. A script without `open` leaves the email unread.

## Which mail starts a run

A Persona acts only on new mail that arrives while it is enabled. Enabling it does not replay earlier mail.

Sandpost looks at the SMTP envelope, which is the list of addresses the application really sent to. So Bcc recipients count, and an address that appears only in the `To` header does not.

If you edit the script, the change applies to later runs. If you disable or delete the Persona, or change its address, runs in progress are cancelled.

## Access

A Persona never sees more mail than its owner. If your [scopes](./scopes.md) do not cover an email, the Persona ignores it. If you lose access during a run, the run stops.

When your access depends on each email, the editor tells you. When your scopes exclude the address completely, Sandpost refuses the Persona.

Owners can list all Personas with the [HTTP API](../reference/http-api.md#personas). They can enable, disable or delete any Persona, but they cannot edit another user's script.

## What a Persona sends

Requests come from the Sandpost server, not from your browser. They are plain `GET` requests, and their user agent contains `Sandpost-Persona`. They carry no cookies and no credentials.

A Persona is not a browser. It does not run JavaScript, load stylesheets or fonts, or submit forms. `open` loads images from `<img>`, `<input type="image">` and `background` attributes, but not images in CSS.

Requests are never repeated, because clicking twice is not the same as clicking once. If Sandpost restarts during a run, waits continue. A request that was in progress is not sent again: its step is marked as interrupted, and the run fails.

### Local and private addresses

By default, a Persona cannot reach `localhost`, private networks or other addresses that are not public. To test links to an application on your own machine, allow them:

```toml
[personas]
allow_internal_addresses = true
```

Or set `SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES=true`. Restart Sandpost after the change. Do not do this on a shared server, because anyone who can send mail to it could reach your internal network.

## Limits

A script can be 16 KiB long. One `wait` can last 10 minutes and a whole run 30 minutes. See [Limits and status](../reference/limits.md#personas) for the full list and the [configuration reference](../configuration/reference.md) for the settings.
