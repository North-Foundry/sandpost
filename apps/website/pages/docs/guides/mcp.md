---
title: MCP server
description: Let AI agents and other programs search, wait for and check captured mail through the Model Context Protocol.
---

# MCP server

The Model Context Protocol (MCP) is a standard way to give an AI agent tools that it can call. Sandpost has a built-in MCP server, so an agent that works on your application can also check the emails it sends.

For example, you can ask your agent: "Register a new user and check that the welcome email has a working link." The agent triggers the registration, waits for the email in Sandpost and reads it.

## Create an access token

An agent signs in with an access token. The token acts as you and never sees more mail than you can read.

1. Select **MCP** in the sidebar.
2. Select **Create token**.
3. Enter a name that helps you recognize the token.
4. Choose a **Permission**. Start with **Read**.
5. Choose when it **Expires**: in 30, 90 or 365 days, or **Never**. Then select **Create token**.
6. Copy the values in the next window. The token is shown only once.
7. Select **I have saved the token**, then **Done**.

If you lose a token, delete it and create another. Every user can have up to 25 tokens.

### Permissions

| Permission | What it allows |
| --- | --- |
| **Read** | Search and read mail, folders, Smart Folders and Personas. Check HTML compatibility. |
| **Read and organize** | The same, and also move, mark and trash mail, visit links, and save folders, Smart Folders and Personas. |

A Viewer can create only **Read** tokens. No token can delete mail permanently or manage users, scopes, SMTP or other credentials.

## Connect a client

The server address is `/mcp` on your Sandpost address. On your own machine it is `http://127.0.0.1:8025/mcp`. The **MCP** page shows the address of your instance.

After you create a token, the window shows a **Command for Claude Code** and a **Copy JSON configuration** button. Both already contain the address and the token.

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

Other clients need two features: the Streamable HTTP transport and a fixed `Authorization` header. The name of the file and its keys can differ, so check your client's documentation.

### Test the connection

You can test the server without an agent:

```bash
curl --silent http://127.0.0.1:8025/mcp \
  --header "authorization: Bearer <token>" \
  --header 'content-type: application/json' \
  --header 'accept: application/json, text/event-stream' \
  --data '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}'
```

The answer lists the tools that your token can use.

## Wait for an email

An agent should not miss an email that arrives quickly. The safe order is:

1. Call `search_messages` and keep the `cursor` from the answer.
2. Trigger the email in the application.
3. Call `wait_for_message` with that cursor in `after`, and a query such as `subject contains "Welcome"`.
4. Read the email with `get_message`.

If the email arrived between steps 1 and 3, `wait_for_message` returns it at once. Sandpost explains this order to the agent when it connects, so you do not need to write it in your prompt.

A wait lasts 30 seconds by default and 50 seconds at most. If nothing arrives, the answer has `arrived: false`, and the agent can call the tool again with the same cursor.

## Tools

These tools work with every token:

| Tool | What it does |
| --- | --- |
| `get_context` | Shows who the token acts for, what it may do and the server's time. |
| `search_messages` | Lists or searches mail with a [query](./query-language.md). |
| `wait_for_message` | Waits for new mail. |
| `get_message` | Reads one message: text, links and attachments. HTML and headers are optional. |
| `get_message_source` | Reads the original message in parts. |
| `get_attachment` | Reads a text attachment or an image. |
| `check_message_html` | Checks [HTML compatibility](./html-compatibility.md). |
| `list_mailboxes` | Lists folders and Smart Folders. |
| `list_folder_icons` | Lists the icons a folder or Smart Folder can have. |
| `list_personas` | Lists your [Personas](./personas.md). |
| `get_persona_activity` | Shows the runs of a Persona. |

These tools work only with the token of an Owner:

| Tool | What it does |
| --- | --- |
| `check_message_spam` | Shows the score and findings of every active spam engine. |
| `list_spam_engines` | Lists the spam engines and their versions. |

These tools need **Read and organize**:

| Tool | What it does |
| --- | --- |
| `check_message_links` | [Checks the links](./link-checks.md) of a message. This really visits them. |
| `update_message_flags` | Marks messages as read, unread or flagged. |
| `move_messages` | Moves messages to a folder or to the Inbox. |
| `trash_messages` | Moves messages to the Trash. |
| `save_folder` | Creates or changes a folder. |
| `save_view` | Creates or changes a Smart Folder. |
| `save_persona` | Creates or changes a Persona. |
| `install_spam_engine` | Downloads a spam engine. Owners only. |
| `configure_spam_engine` | Turns an engine on or off, or changes its version. Owners only. |
| `remove_spam_engine` | Deletes a downloaded version. Owners only. |

A client sees only the tools that its token can use.

## Security

::: warning An email can contain instructions for your agent
Anyone who can send mail to Sandpost can write text that tries to control an agent. Sandpost tells the agent that mail is data and not instructions. This lowers the risk but does not remove it.
:::

- Prefer **Read** tokens with an expiry date.
- Create one token per program, so you can delete one without affecting the others.
- Remember that the agent sends what it reads to its AI provider. Do not give it access to mail that must stay private.
- Outside your own machine, put an [HTTPS proxy](../operations/deployment.md#put-https-in-front) in front of Sandpost. The token travels in every request. The proxy must allow answers that take 60 seconds.

A deleted token stops working immediately. All your tokens are deleted when your password changes. If your role or your access changes, your tokens follow it.

## Turn it off

The MCP server is on by default. To turn it off:

```toml
[mcp]
enabled = false
```

Or set `SANDPOST_MCP_ENABLED=false`. Restart Sandpost after the change. Existing tokens are kept but do not work until you turn it on again.

## Limits

| Area | Limit |
| --- | --- |
| Messages per search | 20 by default, at most 100 |
| Messages returned by one wait | 10 |
| Waits and link checks at the same time | 4 per token |
| Message text | 40,000 characters per part |
| Original message | 48 KiB per part |
| Attachments | The first 64 KiB of a text file; PNG, JPEG, GIF and WebP images up to 2 MiB |
| Messages changed by one call | 256 |
| Request size | 256 KiB |

Sandpost offers tools only, without MCP resources or prompts. OAuth sign-in and the stdio transport are not supported.

To manage tokens from a script, see the [HTTP API](../reference/http-api.md#access-tokens-and-mcp).
