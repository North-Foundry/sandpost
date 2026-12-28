---
title: HTTP and web interface
description: Configure the address of the Sandpost web interface and API, and the public address behind an HTTPS reverse proxy.
---

# HTTP and web interface

One HTTP listener serves the web interface, the [HTTP API](../reference/http-api.md) and the [MCP server](../guides/mcp.md).

## Listener address

```toml
[http]
bind_address = "127.0.0.1"
port = 8025
```

Or set `SANDPOST_HTTP_BIND_ADDRESS` and `SANDPOST_HTTP_PORT`.

With the default address, only programs on the same computer can connect. Use `0.0.0.0` to listen on every IPv4 interface.

::: danger The HTTP listener has no TLS
Passwords and session tokens travel in clear text. Keep the listener on `127.0.0.1`, or put an [HTTPS reverse proxy](../operations/deployment.md#put-https-in-front) in front of it.
:::

## Public address behind a proxy {#public-url}

A reverse proxy is a server that receives HTTPS requests and passes them to Sandpost over plain HTTP. When you use one, set the address that people type in the browser:

```toml
[http]
public_url = "https://mail.example.test"
```

Or set `SANDPOST_HTTP_PUBLIC_URL`. The value cannot have a path, so Sandpost must have its own host name.

Without this setting, sign-in works, but after you reload the page changes fail with `403` and `same_origin_required`. The session cookie is also not limited to HTTPS. Sandpost does not read `X-Forwarded-*` headers, because any client can send them.

Sandpost also uses this address in the public links of shared emails and for the MCP server.

See [Deployment](../operations/deployment.md#put-https-in-front) for proxy examples.

## Sessions

- Without **Remember me**, a session ends after 24 hours or when Sandpost restarts.
- With **Remember me**, it survives a restart and lasts until you sign out.

In both cases, it also ends when an Owner changes the name, password, role or mail access of the account.

## Cookies and the `Origin` header

This matters only if you write your own client. A request that uses the session cookie and changes something must have an `Origin` header that matches the address of Sandpost or the `public_url`. In scripts, use an `Authorization: Bearer` header instead, which does not need `Origin`. See the [HTTP API](../reference/http-api.md).

## MCP endpoint {#mcp}

AI agents connect to the [MCP server](../guides/mcp.md) at `/mcp`, on the same address. It is on by default, and you can [turn it off](../guides/mcp.md#turn-it-off).

## Frontend proxy

You need this only if you work on the Sandpost web interface itself. Sandpost can forward every request that is not for its API to another web server, such as a Vite development server:

```toml
[frontend]
proxy_url = "http://127.0.0.1:5173"
```

The command-line option wins over the file:

```bash
sandpost --frontend-proxy-url http://127.0.0.1:5173
```

There is no environment variable for this setting.
