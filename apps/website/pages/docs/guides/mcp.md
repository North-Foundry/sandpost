---
title: MCP server
description: Let AI agents and other programs search, wait for and check captured mail through the Model Context Protocol.
---

# MCP server

The Model Context Protocol (MCP) is a standard way to give an AI agent tools that it can call. Sandpost has a built-in MCP server, so an agent that works on your application can also check the emails it sends.

For example, you can ask your agent: "Register a new user and check that the welcome email has a working link." The agent triggers the registration, waits for the email in Sandpost and reads it.

## Create an access token

An agent signs in with an access token. The token acts as you and never sees more mail than you can read.

1. Select **MCP** in the sidebar, then **Create token**.
2. Enter a name, and choose a permission and when the token expires.
3. Select **Create token** and copy the values in the next window. The token is shown only once.

There are two permissions:

- **Read:** search and read mail, and check HTML compatibility. Start with this one.
- **Read and organize:** also move, mark and trash mail, check links, and save folders, Smart Folders and Personas. Viewers cannot create this token.

No token can delete mail permanently or manage users, scopes or SMTP.

## Connect a client

After you create a token, the window shows a command for Claude Code and a JSON configuration for other clients. Both already contain your address and the token:

::: code-group

```bash [Claude Code]
claude mcp add --transport http sandpost http://127.0.0.1:8025/mcp --header "Authorization: Bearer <token>"
```

```json [Other clients]
{
  "mcpServers": {
    "sandpost": {
      "type": "http",
      "url": "http://127.0.0.1:8025/mcp",
      "headers": {
        "Authorization": "Bearer <token>"
      }
    }
  }
}
```

:::

A client must support the Streamable HTTP transport and a fixed `Authorization` header. Some clients use other names in their configuration, so check their documentation.

## What an agent can do

The client shows the agent every tool that the token can use. The main ones are:

- `search_messages` finds mail with a [query](./query-language.md).
- `wait_for_message` waits up to 50 seconds for new mail.
- `get_message` reads the text, links and attachments of an email.
- `check_message_html` checks [HTML compatibility](./html-compatibility.md).
- `check_message_links` [checks the links](./link-checks.md). It really visits them, so it needs **Read and organize**.

With the token of an Owner, an agent can also run [spam checks](./spam-checks.md). With **Read and organize**, it can install and configure the spam engines too.

### Wait for an email

An agent could miss an email that arrives quickly. To prevent this, it follows this order:

1. Call `search_messages` and keep the `cursor` from the answer.
2. Trigger the email in the application.
3. Call `wait_for_message` with that cursor in `after`.
4. Read the email with `get_message`.

Sandpost explains this order to the agent when it connects, so you do not need to write it in your prompt.

## Security

::: warning An email can contain instructions for your agent
Anyone who can send mail to Sandpost can write text that tries to control an agent. Sandpost tells the agent that mail is data and not instructions. This lowers the risk but does not remove it.
:::

- Create one token for each program, with an expiry date. A deleted token stops working immediately.
- The agent sends what it reads to its AI provider. Do not give it access to mail that must stay private.
- Outside your own computer, put an [HTTPS proxy](../operations/deployment.md#put-https-in-front) in front of Sandpost, because every request contains the token. The proxy must allow answers that take 60 seconds.
- If you change your password, all your tokens stop working.

## Turn it off

The MCP server is on by default. To turn it off, change this setting and restart Sandpost:

```toml
[mcp]
enabled = false
```

Or set `SANDPOST_MCP_ENABLED=false`.

To manage tokens from a script, use the [HTTP API](../reference/http-api.md#access-tokens-and-mcp).
