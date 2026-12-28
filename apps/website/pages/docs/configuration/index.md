---
title: Configuration overview
description: How Sandpost reads its settings from environment variables, a TOML file and built-in defaults.
---

# Configuration overview

This page shows you how to change Sandpost's settings and which value wins when a setting appears in more than one place. Every setting has a default, so you can run Sandpost without any configuration.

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

Each setting is resolved on its own. You can keep most values in the file and change one port with an environment variable.

One setting is different. The development [frontend proxy](./http.md#frontend-proxy) has a command-line option instead of an environment variable, and the option wins over the file.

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

- Unknown sections, unknown keys, wrong value types and invalid TOML are errors.
- In TOML, choices such as `"auto"` and `"starttls"` must be lowercase strings. In environment variables, letter case does not matter for these choices.
- `true` and `false` must be written exactly like this in environment variables. `yes` and `1` are errors.
- Bind addresses must be IP addresses, such as `127.0.0.1` or `::1`. Write IPv6 addresses without brackets.
- Two listeners cannot use the same address and port. The same port on two different interfaces is allowed.
- A TLS setting that needs a certificate is an error when there is no certificate.
- Some [old variables](./reference.md#removed-variables) were removed. If one is still set, Sandpost stops and tells you what to use instead.

For example, a misspelled key gives this error:

```text
Error: File { path: "/etc/sandpost/config.toml", reason: "TOML parse error at line 2, column 1\n  |\n2 | prot=1\n  | ^^^^\nunknown field `prot`, expected one of `bind_address`, `port`, `auth`, `tls`, `tls_mode`, `tls_certificate`, `tls_private_key`\n" }
```

## Let the system choose a port

Set a port to `0` to get any free port. The startup summary shows the port in the **Listening** rows. This is useful in automated tests.

```bash
SANDPOST_HTTP_PORT=0 SANDPOST_SMTP_PORT=0 SANDPOST_IMAP_PORT=0 sandpost
```

## Application settings

The `[sandpost]` section holds settings that do not belong to one listener:

```toml
[sandpost]
log_level = "info"
max_scope_depth = 2
```

| Setting | Environment variable | Default | Meaning |
| --- | --- | --- | --- |
| `log_level` | `SANDPOST_LOG_LEVEL` | `info` | How much Sandpost logs, for example `warn`, `debug` or `info,sandpost_application=debug` |
| `max_scope_depth` | `SANDPOST_MAX_SCOPE_DEPTH` | `2` | How deep the [scope](../guides/scopes.md) tree can be. A scope without a parent has depth `0` |

If you set `max_scope_depth` lower than the depth of your existing scopes, Sandpost does not start. It does not change or delete any scope.

Logs go to standard error, and to [files in the data directory](./reference.md#logging) that have their own level. Logs on standard error have colors only in a terminal, and only when `NO_COLOR` is not set. The startup summary goes to standard output and does not depend on the log level.

## Next steps

- [HTTP and web interface](./http.md)
- [SMTP listener](./smtp.md)
- [IMAP listener](./imap.md)
- [Storage](./storage.md)
- [Configuration reference](./reference.md)
