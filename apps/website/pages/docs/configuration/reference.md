---
title: Configuration reference
description: Every Sandpost setting with its TOML field, environment variable, default and allowed values.
---

# Configuration reference

This page lists every setting. An environment variable wins over the TOML file, and the TOML file wins over the default. The [overview](./index.md) explains the rules.

## Complete TOML file

This file contains every field with its default value. Fields that start with `#` have no fixed default.

```toml
[sandpost]
log_level = "info"
max_scope_depth = 2

[logging]
file_level = "info"
retention_days = 14
maximum_megabytes = 200

[http]
bind_address = "127.0.0.1"
port = 8025
# public_url = "https://mail.example.test"

[frontend]
# proxy_url = "http://127.0.0.1:5173"

[smtp]
bind_address = "127.0.0.1"
port = 1025
auth = "auto"
tls = "auto"
tls_mode = "starttls"
# tls_certificate = "certs/smtp-chain.pem"
# tls_private_key = "certs/smtp-key.pem"

[imap]
enabled = true
bind_address = "127.0.0.1"
port = 1143
tls = "auto"
tls_mode = "implicit"
# tls_certificate = "certs/imap-chain.pem"
# tls_private_key = "certs/imap-key.pem"
# host = "imap.example.test"
max_connections = 64

[mcp]
enabled = true

[storage]
data_directory = ""
database_path = "sandpost.sqlite3"

[link_check]
allow_internal_addresses = false

[spam_check]
catalog_updates = true
# catalog = "/path/to/catalog.json"
# rules_directory = "/path/to/rules"

[personas]
allow_internal_addresses = false
maximum_wait_seconds = 600
execution_timeout_seconds = 1800
concurrent_executions = 64
concurrent_requests = 8

[outbound]
allow_internal_addresses = false
concurrent_deliveries = 4
maximum_attempts = 8
retry_delay_seconds = 60
secret_key_file = "outbound-secret.key"
```

Unknown sections and fields stop startup. Do not use a file written for a newer version with an older one.

## Configuration file and application

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_CONFIG` | none | `~/.sandpost/config.toml` | The file to read. A file that you name here must exist |
| `SANDPOST_LOG_LEVEL` | `sandpost.log_level` | `info` | Filter for the logs on standard error, such as `warn` or `info,sandpost_application=debug` |
| `SANDPOST_MAX_SCOPE_DEPTH` | `sandpost.max_scope_depth` | `2` | Deepest level of the [scope](../guides/scopes.md) tree. The first level is `0` |

## Log files {#logging}

Sandpost writes one log file per hour in the `logs` folder of the [data directory](./storage.md). Owners can read them in **Administration → Logs**. These settings do not change the logs on standard error.

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_LOG_FILE_LEVEL` | `logging.file_level` | `info` | `error`, `warn`, `info`, `debug`, `trace` or a filter. `off` writes no files and turns off crash detection |
| `SANDPOST_LOG_RETENTION_DAYS` | `logging.retention_days` | `14` | Days to keep, today included, 1 to 3650 |
| `SANDPOST_LOG_MAXIMUM_MEGABYTES` | `logging.maximum_megabytes` | `200` | Space for all log files, 50 to 100000 |

## HTTP

See [HTTP and web interface](./http.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_HTTP_BIND_ADDRESS` | `http.bind_address` | `127.0.0.1` | IPv4 or IPv6 address |
| `SANDPOST_HTTP_PORT` | `http.port` | `8025` | 0 to 65535. `0` lets the system choose |
| `SANDPOST_HTTP_PUBLIC_URL` | `http.public_url` | none | Address that browsers use behind a [reverse proxy](./http.md#public-url). `http://` or `https://`, without a path |
| none | `frontend.proxy_url` | none | Web server for frontend development. The option `--frontend-proxy-url` wins over the file |

## SMTP

See [SMTP listener](./smtp.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_SMTP_BIND_ADDRESS` | `smtp.bind_address` | `127.0.0.1` | IPv4 or IPv6 address |
| `SANDPOST_SMTP_PORT` | `smtp.port` | `1025` | 0 to 65535. `0` lets the system choose |
| `SANDPOST_SMTP_AUTH` | `smtp.auth` | `auto` | `auto`, `required` or `optional` |
| `SANDPOST_SMTP_TLS` | `smtp.tls` | `auto` | `auto`, `required` or `off` |
| `SANDPOST_SMTP_TLS_MODE` | `smtp.tls_mode` | `starttls` | `starttls` or `implicit` |
| `SANDPOST_SMTP_TLS_CERTIFICATE` | `smtp.tls_certificate` | none | PEM certificate chain. Set it together with the key |
| `SANDPOST_SMTP_TLS_PRIVATE_KEY` | `smtp.tls_private_key` | none | PEM private key |

## IMAP

See [IMAP listener](./imap.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_IMAP_ENABLED` | `imap.enabled` | `true` | `true` or `false` |
| `SANDPOST_IMAP_BIND_ADDRESS` | `imap.bind_address` | `127.0.0.1` | IPv4 or IPv6 address |
| `SANDPOST_IMAP_PORT` | `imap.port` | `1143` | 0 to 65535. `0` lets the system choose |
| `SANDPOST_IMAP_TLS` | `imap.tls` | `auto` | `auto`, `required` or `off` |
| `SANDPOST_IMAP_TLS_MODE` | `imap.tls_mode` | `implicit` | `implicit` or `starttls` |
| `SANDPOST_IMAP_TLS_CERTIFICATE` | `imap.tls_certificate` | SMTP certificate | PEM certificate chain. Set it together with the key |
| `SANDPOST_IMAP_TLS_PRIVATE_KEY` | `imap.tls_private_key` | SMTP private key | PEM private key |
| `SANDPOST_IMAP_HOST` | `imap.host` | Address of the listener | Host name in the connection instructions |
| `SANDPOST_IMAP_MAX_CONNECTIONS` | `imap.max_connections` | `64` | Connections at the same time, 1 to 10000 |

## Storage

See [Storage](./storage.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_DATA_DIRECTORY` | `storage.data_directory` | [Depends on the platform](./storage.md#find-the-data-directory) | Data directory |
| `SANDPOST_DATABASE_PATH` | `storage.database_path` | `sandpost.sqlite3` | Database file. A relative path starts from the data directory |

## Link checks

See [Link checks](../guides/link-checks.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES` | `link_check.allow_internal_addresses` | `false` | `true` lets link checks contact loopback, private and other non-public addresses |

## Spam checks {#spam-check}

Owners download and choose the spam engines in **Administration → Spam**. These settings only decide where engines and rules come from.

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_SPAM_CHECK_CATALOG_UPDATES` | `spam_check.catalog_updates` | `true` | At startup, look on GitHub for new engine versions. Nothing is installed without an Owner. `false` makes no request |
| `SANDPOST_SPAM_CHECK_CATALOG` | `spam_check.catalog` | none | A local catalog file to use instead. Sandpost runs the programs it lists, so use only one that you trust |
| `SANDPOST_SPAM_CHECK_RULES_DIRECTORY` | `spam_check.rules_directory` | none | Another folder for your own rules. Rules can run code, so limit who can write there |

## Personas

See [Personas](../guides/personas.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES` | `personas.allow_internal_addresses` | `false` | `true` lets Personas contact loopback, private and other non-public addresses |
| `SANDPOST_PERSONAS_MAXIMUM_WAIT_SECONDS` | `personas.maximum_wait_seconds` | `600` | Longest single `wait` in a script. At least 1, and at most three quarters of the execution timeout |
| `SANDPOST_PERSONAS_EXECUTION_TIMEOUT_SECONDS` | `personas.execution_timeout_seconds` | `1800` | Longest run of a Persona, 4 to 86400 |
| `SANDPOST_PERSONAS_CONCURRENT_EXECUTIONS` | `personas.concurrent_executions` | `64` | Runs at the same time, including the ones that wait, 1 to 1024 |
| `SANDPOST_PERSONAS_CONCURRENT_REQUESTS` | `personas.concurrent_requests` | `8` | HTTP requests at the same time, 1 to 256 |

## Relay and forwarding {#outbound}

See [Relay and forwarding](../guides/relay-and-forwarding.md). These settings are limits. They do not turn delivery on: an Owner does that in the web interface.

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES` | `outbound.allow_internal_addresses` | `false` | `true` lets SMTP Outbounds connect to loopback, private and other non-public addresses |
| `SANDPOST_OUTBOUND_CONCURRENT_DELIVERIES` | `outbound.concurrent_deliveries` | `4` | Delivery attempts at the same time, 1 to 64 |
| `SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS` | `outbound.maximum_attempts` | `8` | Attempts before Sandpost gives up, 1 to 100 |
| `SANDPOST_OUTBOUND_RETRY_DELAY_SECONDS` | `outbound.retry_delay_seconds` | `60` | Wait before the second attempt, 1 to 86400. It doubles after each attempt, up to one hour |
| `SANDPOST_OUTBOUND_SECRET_KEY_FILE` | `outbound.secret_key_file` | `outbound-secret.key` | [Key file](./storage.md#move-the-key-file) for stored passwords. A relative path starts from the data directory |

## MCP {#mcp}

See [MCP](../guides/mcp.md).

| Variable | TOML field | Default | Meaning |
| --- | --- | --- | --- |
| `SANDPOST_MCP_ENABLED` | `mcp.enabled` | `true` | `false` turns the `/mcp` endpoint off |

## Rules for paths and empty values

| Setting | Relative path in TOML starts from | Relative path in a variable starts from |
| --- | --- | --- |
| Data directory | Directory of the TOML file | Working directory |
| Certificates and private keys | Directory of the TOML file | Working directory |
| Database file and outbound key file | Data directory | Data directory |

An empty variable is not always the same as a missing one:

- For `SANDPOST_DATA_DIRECTORY`, `SANDPOST_DATABASE_PATH` and `SANDPOST_OUTBOUND_SECRET_KEY_FILE`, an empty value is ignored. The TOML file or the default is used.
- For `SANDPOST_HTTP_PUBLIC_URL` and `SANDPOST_IMAP_HOST`, an empty value removes the value from the TOML file.
- For ports, addresses, numbers, choices, `true`/`false` settings, certificate files and `SANDPOST_CONFIG`, an empty value is an error.

## Values in the container image

The container image sets these variables:

| Variable | Value |
| --- | --- |
| `HOME` | `/data` |
| `SANDPOST_DATA_DIRECTORY` | `/data` |
| `SANDPOST_HTTP_BIND_ADDRESS` | `0.0.0.0` |
| `SANDPOST_HTTP_PORT` | `8025` |
| `SANDPOST_SMTP_BIND_ADDRESS` | `0.0.0.0` |
| `SANDPOST_SMTP_PORT` | `1025` |
| `SANDPOST_IMAP_ENABLED` | `false` |

Variables win over the TOML file. If you mount a TOML file in the container, these settings in the file have no effect. Change them with `--env`.

## Removed variables

If one of these variables is set, Sandpost does not start and prints a message:

| Variable | Use instead |
| --- | --- |
| `SANDPOST_HTTP_LISTEN` | `SANDPOST_HTTP_BIND_ADDRESS` and `SANDPOST_HTTP_PORT` |
| `SANDPOST_SMTP_LISTEN` | `SANDPOST_SMTP_BIND_ADDRESS` and `SANDPOST_SMTP_PORT` |
| `SANDPOST_IMAP_LISTEN` | `SANDPOST_IMAP_BIND_ADDRESS` and `SANDPOST_IMAP_PORT`, or `SANDPOST_IMAP_ENABLED=false` to turn IMAP off |
| `SANDPOST_SMTP_ENDPOINT`, `SANDPOST_SMTP_ENDPOINTS` | Nothing. There is one SMTP server, and applications sign in with [SMTP accesses](../guides/smtp-access.md) |

## What you cannot configure

- TLS for the HTTP listener. Use a [reverse proxy](../operations/deployment.md#put-https-in-front).
- SMTP and IMAP protocol limits, such as the 10 MiB message size. The number of IMAP connections is the only exception.
