---
title: Configuration overview
description: How Sandpost reads its settings from environment variables, a TOML file and built-in defaults.
---

# Configuration overview

Every setting has a default, so you can run Sandpost without any configuration. You change a setting with an environment variable or in a TOML file.

## Change a setting

You can use an environment variable:

```bash
SANDPOST_HTTP_PORT=9025 sandpost
```

Or you can write the setting in a TOML file at `~/.sandpost/config.toml`:

```toml
[http]
port = 9025

[smtp]
port = 2525

[imap]
port = 2143
```

Sandpost reads its settings once, when it starts. Restart it after you change the file or the environment.

The [configuration reference](./reference.md) lists every setting.

## Which value wins

For each setting, Sandpost uses the first value it finds, in this order:

1. The environment variable, such as `SANDPOST_SMTP_PORT`.
2. The TOML file, such as `port` under `[smtp]`.
3. The built-in default.

So you can keep most values in the file and change one port with an environment variable.

## Choose the configuration file

The default file is `~/.sandpost/config.toml`. It is optional, and Sandpost never creates it.

To use another file, set `SANDPOST_CONFIG`. This file must exist, or Sandpost does not start.

```bash
SANDPOST_CONFIG=/etc/sandpost/config.toml sandpost
```

The startup summary shows the file that was read, under **Storage**, in the **Configuration** row. If there is no file, the row says `defaults and environment`.

The [desktop app](../install/desktop.md) reads the same file and the same environment variables. Variables that you set in a terminal do not reach an app that you open from the Dock or the Start menu, so use the file for the app.

## Mistakes stop startup

Sandpost does not ignore a wrong setting. It stops and prints the reason. These are the main rules:

- Unknown sections, unknown keys and wrong value types are errors.
- In TOML, write choices such as `"auto"` in lowercase.
- Write `true` and `false` exactly like this. `yes` and `1` are errors.
- Addresses must be IP addresses, such as `127.0.0.1` or `::1`, not names.
- Two listeners cannot use the same address and port.
- Some [old variables](./reference.md#removed-variables) were removed. If one is still set, Sandpost stops and tells you what to use instead.

For example, a misspelled key gives this error:

```text
Error: File { path: "/etc/sandpost/config.toml", reason: "TOML parse error at line 2, column 1\n  |\n2 | prot=1\n  | ^^^^\nunknown field `prot`, expected one of `bind_address`, `port`, `auth`, `tls`, `tls_mode`, `tls_certificate`, `tls_private_key`\n" }
```

## Let the system choose a port

Set a port to `0` to get any free port, for example in automated tests. The startup summary shows the port in the **Listening** rows.

```bash
SANDPOST_HTTP_PORT=0 SANDPOST_SMTP_PORT=0 SANDPOST_IMAP_PORT=0 sandpost
```

## Next steps

- [HTTP and web interface](./http.md)
- [SMTP listener](./smtp.md)
- [IMAP listener](./imap.md)
- [Storage](./storage.md)
- [Configuration reference](./reference.md)
