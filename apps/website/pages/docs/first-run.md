---
title: First-run setup
description: Create the first Owner account with the setup key that Sandpost prints when it starts.
---

# First-run setup

A new Sandpost instance has no accounts. This page shows how to create the first one, the Owner, who manages the instance. A setup key protects this step, so only a person who can see the server output can do it.

In the [desktop app](./install/desktop.md) you do not need a key. The app opens directly on **Create your account**.

## Find the setup key

While there is no Owner, Sandpost prints a new key each time it starts:

```text
INSTANCE NOT INITIALIZED

Complete the initial setup using the web interface.
Local setup URL: http://127.0.0.1:8025/setup

Setup key:
SP-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
```

Version 0.6.0-beta.3 and earlier print `Bootstrap secret:` in place of `Setup key:`. The value works in the same way.

| How you run Sandpost | Where to find the key |
| --- | --- |
| In a terminal | In that terminal |
| Docker | `docker logs sandpost` |
| systemd service | `journalctl --unit sandpost`, with the name of your service in place of `sandpost` |

The log can also show keys from earlier starts. Use the last one.

If you lose the key, restart Sandpost and use the new one. The old key stops working.

## Create the Owner

1. Open the setup URL, for example `http://127.0.0.1:8025/setup`. If Sandpost runs on another computer, use the address of that computer in place of `127.0.0.1`.
2. Under **Set up this instance**, paste the key into **Setup key** and select **Continue**.
3. Under **Create your account**, fill in the fields:
   - **Name**: 1 to 100 printable characters.
   - **Email**: the address you will sign in with. You cannot change it later.
   - **Password**: at least 12 characters. Enter it again in **Confirm password**.
4. Select **Create account**.
5. Sign in with the same email address and password.

After you enter the key, you have ten minutes to create the account. If the time ends or Sandpost restarts, enter the key again. After a restart, use the new key.

If another person finishes the setup first, the page shows the sign-in form.

Setup stays open as long as the instance has no Owner, even if it has other accounts. Creating the Owner does not change those accounts.

## Set up with the API

You can do the same over HTTP, for example in a script.

1. Check whether the instance needs setup:

   ```bash
   SANDPOST_URL=http://127.0.0.1:8025
   curl --silent "${SANDPOST_URL}/api/v1/instance"
   # {"initialized":false,"setupKeyRequired":true}
   ```

2. Exchange the setup key for a temporary authorization, valid for ten minutes:

   ```bash
   SETUP_KEY='SP-paste-the-setup-key'
   curl --silent --request POST "${SANDPOST_URL}/api/v1/setup/authorize" \
     --header 'content-type: application/json' \
     --data "{\"setupKey\":\"${SETUP_KEY}\"}"
   # {"authorization":"SETUP-…"}
   ```

3. Create the Owner. Send the authorization in the field `setupKey`, which 0.6.0-beta.3 and earlier call `bootstrapSecret`:

   ```bash
   SETUP_AUTHORIZATION='SETUP-paste-the-authorization'
   curl --silent --request POST "${SANDPOST_URL}/api/v1/setup" \
     --header 'content-type: application/json' \
     --data "{\"setupKey\":\"${SETUP_AUTHORIZATION}\",\"name\":\"Ada Owner\",\"email\":\"owner@example.test\",\"password\":\"use-a-long-unique-password\"}"
   # {"initialized":true}
   ```

Setup does not sign you in. Use `POST /api/v1/login` next. See the [HTTP API reference](./reference/http-api.md).

## Next steps

- [Send your first email](./first-email.md) to check that Sandpost captures mail.
- [Create accounts](./guides/users-and-roles.md) for your team.
- [Create SMTP accesses](./guides/smtp-access.md) for applications that send to a shared instance.
