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
# rules_directory = "/path/to/rules" # ~/.sandpost by default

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

- `SANDPOST_CONFIG`. Default: `~/.sandpost/config.toml`. The file to read. A file that you name here must exist.
- `sandpost.log_level` or `SANDPOST_LOG_LEVEL`. Default: `info`. Filter for the logs on standard error, such as `warn` or `info,sandpost_application=debug`.
- `sandpost.max_scope_depth` or `SANDPOST_MAX_SCOPE_DEPTH`. Default: `2`. Deepest level of the [scope](../guides/scopes.md) tree. The first level is `0`.

## Log files {#logging}

Sandpost writes one log file per hour in the `logs` folder of the [data directory](./storage.md). Owners can read them in **Administration → Logs**. These settings do not change the logs on standard error.

- `logging.file_level` or `SANDPOST_LOG_FILE_LEVEL`. Default: `info`. `error`, `warn`, `info`, `debug`, `trace` or a filter. `off` writes no files and turns off crash detection.
- `logging.retention_days` or `SANDPOST_LOG_RETENTION_DAYS`. Default: `14`. Days to keep, today included, 1 to 3650.
- `logging.maximum_megabytes` or `SANDPOST_LOG_MAXIMUM_MEGABYTES`. Default: `200`. Space for all log files, 50 to 100000.

## HTTP

See [HTTP and web interface](./http.md).

- `http.bind_address` or `SANDPOST_HTTP_BIND_ADDRESS`. Default: `127.0.0.1`. IPv4 or IPv6 address.
- `http.port` or `SANDPOST_HTTP_PORT`. Default: `8025`. 0 to 65535. `0` lets the system choose.
- `http.public_url` or `SANDPOST_HTTP_PUBLIC_URL`. Address that browsers use behind a [reverse proxy](./http.md#public-url). `http://` or `https://`, without a path.
- `frontend.proxy_url`. Web server for frontend development. The option `--frontend-proxy-url` wins over the file.

## SMTP

See [SMTP listener](./smtp.md).

- `smtp.bind_address` or `SANDPOST_SMTP_BIND_ADDRESS`. Default: `127.0.0.1`. IPv4 or IPv6 address.
- `smtp.port` or `SANDPOST_SMTP_PORT`. Default: `1025`. 0 to 65535. `0` lets the system choose.
- `smtp.auth` or `SANDPOST_SMTP_AUTH`. Default: `auto`. One of `auto`, `required` or `optional`.
- `smtp.tls` or `SANDPOST_SMTP_TLS`. Default: `auto`. One of `auto`, `required` or `off`.
- `smtp.tls_mode` or `SANDPOST_SMTP_TLS_MODE`. Default: `starttls`. One of `starttls` or `implicit`.
- `smtp.tls_certificate` or `SANDPOST_SMTP_TLS_CERTIFICATE`. PEM certificate chain. Set it together with the key.
- `smtp.tls_private_key` or `SANDPOST_SMTP_TLS_PRIVATE_KEY`. PEM private key.

## IMAP

See [IMAP listener](./imap.md).

- `imap.enabled` or `SANDPOST_IMAP_ENABLED`. Default: `true`. Turns IMAP on or off.
- `imap.bind_address` or `SANDPOST_IMAP_BIND_ADDRESS`. Default: `127.0.0.1`. IPv4 or IPv6 address.
- `imap.port` or `SANDPOST_IMAP_PORT`. Default: `1143`. 0 to 65535. `0` lets the system choose.
- `imap.tls` or `SANDPOST_IMAP_TLS`. Default: `auto`. One of `auto`, `required` or `off`.
- `imap.tls_mode` or `SANDPOST_IMAP_TLS_MODE`. Default: `implicit`. One of `implicit` or `starttls`.
- `imap.tls_certificate` or `SANDPOST_IMAP_TLS_CERTIFICATE`. Default: the SMTP certificate. PEM certificate chain. Set it together with the key.
- `imap.tls_private_key` or `SANDPOST_IMAP_TLS_PRIVATE_KEY`. Default: the SMTP private key. PEM private key.
- `imap.host` or `SANDPOST_IMAP_HOST`. Default: the address of the listener. Host name in the connection instructions.
- `imap.max_connections` or `SANDPOST_IMAP_MAX_CONNECTIONS`. Default: `64`. Connections at the same time, 1 to 10000.

## Storage

See [Storage](./storage.md).

- `storage.data_directory` or `SANDPOST_DATA_DIRECTORY`. Default: [depends on the platform](./storage.md#find-the-data-directory). Data directory.
- `storage.database_path` or `SANDPOST_DATABASE_PATH`. Default: `sandpost.sqlite3`. Database file. A relative path starts from the data directory.

## Link checks

See [Link checks](../guides/link-checks.md).

- `link_check.allow_internal_addresses` or `SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES`. Default: `false`. `true` lets link checks contact loopback, private and other non-public addresses.

## Spam checks {#spam-check}

See [Spam checks](../guides/spam-checks.md).

Owners download and choose the spam engines in **Administration → Spam**. These settings only decide where engines and rules come from.

- `spam_check.catalog_updates` or `SANDPOST_SPAM_CHECK_CATALOG_UPDATES`. Default: `true`. At startup, look on GitHub for new engine versions. Nothing is installed without an Owner. `false` makes no request.
- `spam_check.catalog` or `SANDPOST_SPAM_CHECK_CATALOG`. A local catalog file to use instead. Sandpost runs the programs it lists, so use only one that you trust.
- `spam_check.rules_directory` or `SANDPOST_SPAM_CHECK_RULES_DIRECTORY`. Default: `~/.sandpost`. The folder with your own rules, with one subfolder for each engine. Rules can run code, so limit who can write there.

## Personas

See [Personas](../guides/personas.md).

- `personas.allow_internal_addresses` or `SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES`. Default: `false`. `true` lets Personas contact loopback, private and other non-public addresses.
- `personas.maximum_wait_seconds` or `SANDPOST_PERSONAS_MAXIMUM_WAIT_SECONDS`. Default: `600`. Longest single `wait` in a script. At least 1, and at most three quarters of the execution timeout.
- `personas.execution_timeout_seconds` or `SANDPOST_PERSONAS_EXECUTION_TIMEOUT_SECONDS`. Default: `1800`. Longest run of a Persona, 4 to 86400.
- `personas.concurrent_executions` or `SANDPOST_PERSONAS_CONCURRENT_EXECUTIONS`. Default: `64`. Runs at the same time, including the ones that wait, 1 to 1024.
- `personas.concurrent_requests` or `SANDPOST_PERSONAS_CONCURRENT_REQUESTS`. Default: `8`. HTTP requests at the same time, 1 to 256.

## Relay and forwarding {#outbound}

See [Relay and forwarding](../guides/relay-and-forwarding.md). These settings are limits. They do not turn delivery on: an Owner does that in the web interface.

- `outbound.allow_internal_addresses` or `SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES`. Default: `false`. `true` lets SMTP Outbounds connect to loopback, private and other non-public addresses.
- `outbound.concurrent_deliveries` or `SANDPOST_OUTBOUND_CONCURRENT_DELIVERIES`. Default: `4`. Delivery attempts at the same time, 1 to 64.
- `outbound.maximum_attempts` or `SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS`. Default: `8`. Attempts before Sandpost gives up, 1 to 100.
- `outbound.retry_delay_seconds` or `SANDPOST_OUTBOUND_RETRY_DELAY_SECONDS`. Default: `60`. Wait before the second attempt, 1 to 86400. It doubles after each attempt, up to one hour.
- `outbound.secret_key_file` or `SANDPOST_OUTBOUND_SECRET_KEY_FILE`. Default: `outbound-secret.key`. [Key file](./storage.md#move-the-key-file) for stored passwords. A relative path starts from the data directory.

## MCP {#mcp}

See [MCP](../guides/mcp.md).

- `mcp.enabled` or `SANDPOST_MCP_ENABLED`. Default: `true`. `false` turns the `/mcp` endpoint off.

## Rules for paths and empty values

- **Data directory, certificates and private keys:** in TOML, from the directory of the TOML file. In a variable, from the directory where you run Sandpost.
- **Database file, outbound key file, spam catalog and spam rules:** always from the data directory.

An empty variable is not always the same as a missing one:

- For the paths of data, database, outbound key file, spam catalog and spam rules, an empty value is ignored. The TOML file or the default is used.
- For `SANDPOST_HTTP_PUBLIC_URL` and `SANDPOST_IMAP_HOST`, an empty value removes the value from the TOML file.
- For ports, addresses, numbers, choices, `true`/`false` settings, certificate files and `SANDPOST_CONFIG`, an empty value is an error.

## Values in the container image

The container image sets these variables:

- `HOME=/data`
- `SANDPOST_DATA_DIRECTORY=/data`
- `SANDPOST_HTTP_BIND_ADDRESS=0.0.0.0`
- `SANDPOST_HTTP_PORT=8025`
- `SANDPOST_SMTP_BIND_ADDRESS=0.0.0.0`
- `SANDPOST_SMTP_PORT=1025`
- `SANDPOST_IMAP_BIND_ADDRESS=0.0.0.0`
- `SANDPOST_IMAP_PORT=1143`

Variables win over the TOML file. If you mount a TOML file in the container, these settings in the file have no effect. Change them with `--env`.

## Removed variables

If one of these variables is set, Sandpost does not start and prints a message:

- `SANDPOST_HTTP_LISTEN`: use `SANDPOST_HTTP_BIND_ADDRESS` and `SANDPOST_HTTP_PORT`.
- `SANDPOST_SMTP_LISTEN`: use `SANDPOST_SMTP_BIND_ADDRESS` and `SANDPOST_SMTP_PORT`.
- `SANDPOST_IMAP_LISTEN`: use `SANDPOST_IMAP_BIND_ADDRESS` and `SANDPOST_IMAP_PORT`, or `SANDPOST_IMAP_ENABLED=false` to turn IMAP off.
- `SANDPOST_SMTP_ENDPOINT`, `SANDPOST_SMTP_ENDPOINTS`: remove them. There is one SMTP server, and applications sign in with [SMTP accesses](../guides/smtp-access.md).

## What you cannot configure

- TLS for the HTTP listener. Use a [reverse proxy](../operations/deployment.md#put-https-in-front).
- SMTP and IMAP protocol limits, such as the 10 MiB message size. The number of IMAP connections is the only exception.
