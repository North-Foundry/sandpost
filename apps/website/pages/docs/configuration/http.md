---
title: HTTP and web interface
description: Configure the address of the Sandpost web interface and API, and the public address behind an HTTPS reverse proxy.
---

# HTTP and web interface

This page shows you how to change the address of the web interface and how to tell Sandpost its public HTTPS address. One HTTP listener serves the web interface, the [HTTP API](../reference/http-api.md) and live updates.

## Listener address

```toml
[http]
bind_address = "127.0.0.1"
port = 8025
```

| TOML field | Environment variable | Default |
| --- | --- | --- |
| `http.bind_address` | `SANDPOST_HTTP_BIND_ADDRESS` | `127.0.0.1` |
| `http.port` | `SANDPOST_HTTP_PORT` | `8025` |
| `http.public_url` | `SANDPOST_HTTP_PUBLIC_URL` | none |

With the default address, only programs on the same computer can connect. Use `0.0.0.0` to listen on every IPv4 interface.

When you listen on every interface, the startup summary shows a `127.0.0.1` link that you can open on the same computer. The **Listening** row shows the real address.

::: danger The HTTP listener has no TLS
Passwords and session tokens travel in clear text. Keep the listener on `127.0.0.1`, or put an [HTTPS reverse proxy](../operations/deployment.md#put-https-in-front) in front of it.
:::

## Public address behind a proxy {#public-url}

A reverse proxy is a server that receives HTTPS requests and passes them to Sandpost over plain HTTP. When you use one, set the address that people type in the browser:

```toml
[http]
public_url = "https://mail.example.test"
```

The value is `http://` or `https://`, a host name and, if needed, a port. It cannot have a path, so Sandpost must have its own host name. An empty value means that no public address is set.

The setting does two things:

- With an `https://` address, Sandpost marks the session cookie as `Secure`, so browsers send it only over HTTPS.
- Sandpost accepts changes that come from pages at this address.

Without it, Sandpost does not know that the browser uses HTTPS. After you reload the page, changes fail with `403` and `same_origin_required`.

Sandpost does not read `X-Forwarded-Proto` or other `X-Forwarded-*` headers, because any client can send them. The startup summary shows the configured value in the **Public URL** row.

See [Deployment](../operations/deployment.md#put-https-in-front) for proxy examples.

## Sessions

When you sign in, Sandpost creates a session. How long it lasts depends on **Remember me**:

| Sign-in | The session ends |
| --- | --- |
| Without **Remember me** | After 24 hours, when the browser drops its session cookies, or when Sandpost restarts |
| With **Remember me** | When you sign out or your account is changed. It survives a restart of Sandpost |

The browser stores a remembered session in a cookie that lasts 400 days. Each time you open Sandpost, the 400 days start again.

A session also ends when an Owner saves a change to the account, such as a new password, role or mail access. The user must then sign in again. Changing only the assigned scopes does not end the session.

## Cookies and the `Origin` header

This section matters if you write your own client.

The session cookie is `HttpOnly` and `SameSite=Strict`. When a request uses the cookie and changes something, it must have an `Origin` header that matches the address of Sandpost or the `public_url`. If it does not match, the answer is `403` with `same_origin_required`.

Requests with an `Authorization: Bearer` header do not need `Origin`. Scripts should use this header. See the [HTTP API](../reference/http-api.md).

## MCP endpoint {#mcp}

The HTTP listener also serves an [MCP endpoint](../guides/mcp.md) for AI agents at `/mcp`. It is on by default. To turn it off:

```toml
[mcp]
enabled = false
```

The environment variable is `SANDPOST_MCP_ENABLED`. When the endpoint is off, `/mcp` answers `404`. Existing access tokens are kept.

If you set `public_url`, Sandpost shows it as the address of the MCP endpoint.

## Frontend proxy

You need this only if you work on the Sandpost web interface itself. Sandpost can forward every request that is not for its API to another web server, such as a Vite development server. WebSocket connections are forwarded too.

```toml
[frontend]
proxy_url = "http://127.0.0.1:5173"
```

You can also use a command-line option. It wins over the file:

```bash
sandpost --frontend-proxy-url http://127.0.0.1:5173
```

There is no environment variable for this setting.

The value must be an `http` or `https` address without a path or credentials. It cannot be the address of Sandpost itself. For `https`, the certificate must be trusted by the system. If the other server does not answer, Sandpost returns `502`.
