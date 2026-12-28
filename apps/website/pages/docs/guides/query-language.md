---
title: Query language
description: Write queries that find mail by sender, recipient, subject, headers, size or date.
---

# Query language

This page shows you how to write a query, and lists every field and operator. You use the same language in the search box, smart folders, [scopes](./scopes.md) and the API.

A query compares a **field** with a **value**:

```text
from.domain == "shop.test"
```

Combine comparisons with `and`, `or` and `not`:

```text
from.domain == "shop.test" and subject contains "Reset your password"
```

## Examples

Mail to one customer about passwords:

```text
envelope.to.address == "customer@example.test" and subject contains "password"
```

Large messages with attachments:

```text
has_attachments == true and size > 5000000
```

Mail that your application marked with a header:

```text
header["X-App"] == "billing"
```

Mail received since 1 October 2026, 00:00 UTC:

```text
received_at >= 1790812800
```

Mail that is not from your main domain:

```text
not (from.domain == "example.test")
```

Some text anywhere in the message, including the headers:

```text
content contains "order-4711"
```

## Syntax

- Put text in double or single quotes: `"billing"` or `'billing'`.
- Inside quotes, `\n`, `\r` and `\t` mean new line, carriage return and tab. Before any other character, the backslash is removed, so `\"` gives a quote.
- Write numbers as whole numbers, without units or separators: `5000000`, not `5MB`.
- `true` and `false` are values for `has_attachments`. They are also complete queries. An empty query matches everything.
- Field names and words such as `and` or `contains` can be upper or lower case.
- There are no comments.

`not` applies first, then `and`, then `or`. Use parentheses to change this. These two queries are different:

```text
from.domain == "a.test" or from.domain == "b.test" and has_attachments == true
```

```text
(from.domain == "a.test" or from.domain == "b.test") and has_attachments == true
```

The first matches all mail from `a.test`. The second needs an attachment in every case.

## Fields

| Field | Type | What it contains |
| --- | --- | --- |
| `envelope.from.address`, `envelope.from.domain` | Text, can be missing | The sender given to the SMTP server |
| `envelope.to.address`, `envelope.to.domain` | List of text | The recipients given to the SMTP server |
| `from.address`, `from.domain` | List of text | The `From` header |
| `to.address`, `to.domain` | List of text | The `To` header |
| `cc.address`, `cc.domain` | List of text | The `Cc` header |
| `subject` | Text | The subject |
| `text` | Text | The plain-text body |
| `html` | Text | The HTML source of the body |
| `content` | List of text | Subject, text, HTML, all addresses, `Message-ID`, and header names and values |
| `message_id` | Text, can be missing | The `Message-ID` header, without `<` and `>` |
| `header["name"]` | List of text | Every value of one header. The name can be upper or lower case |
| `received_at` | Number | When Sandpost received the message, in Unix seconds (UTC) |
| `size` | Number | Message size in bytes |
| `attachment_count` | Number | Number of attachments |
| `has_attachments` | True or false | Whether the message has attachments |

You can leave out `.address`: `from == "dev@example.test"` is the same as `from.address == "dev@example.test"`. This works for `envelope.from`, `envelope.to`, `from`, `to` and `cc`.

If a message has only a plain-text body or only an HTML body, Sandpost creates the other one from it. So `text` and `html` both have a value.

You cannot search for attachment file names.

### Envelope or header?

The **envelope** is what the application tells the SMTP server. The **headers** are part of the message. They are often the same, but not always.

Use `envelope.to` to find who a message was really sent to. This includes Bcc recipients, which do not appear in `to` or `cc`. There is no `bcc` field.

## Operators

| Operator | Works with | Meaning |
| --- | --- | --- |
| `==`, `!=` | All fields | Equal, not equal |
| `contains` | Text | The value appears somewhere in the text |
| `starts_with`, `ends_with` | Text | The text starts or ends with the value |
| `matches` | Text | The whole text matches a [pattern](#patterns) |
| `>`, `>=`, `<`, `<=` | Numbers, and text except addresses and domains | Greater or less than. Text is compared in character order |

`has_attachments` needs a comparison: write `has_attachments == true`, not `has_attachments` alone.

### Upper and lower case

| Field | Does case matter? |
| --- | --- |
| Addresses and domains | No |
| `content` | No |
| `subject`, `text`, `html`, `message_id` and header values | **Yes** |

So `subject contains "reset"` does not find "Reset your password". To ignore case, search in `content`. Only the letters A to Z ignore case: `é` and `É` are always different.

### Patterns

With `matches`, `*` stands for any number of characters and `?` for exactly one:

```text
to.address matches "*+staging@*.test"
```

```text
subject matches "Order #????? confirmed"
```

The pattern must match the whole text. You cannot search for a literal `*` or `?` with `matches`. Use `contains` for that.

## Exclude a value from a list

Take care with `!=` on recipients, senders and headers. These fields can have several values, and a comparison is true when **any** value matches.

Say a message goes to `a@recipient.test` and `b@other.test`. This query finds it, because one recipient is on another domain:

```text
to.domain != "recipient.test"
```

To find mail with **no** recipient on that domain, use `not` with `==`:

```text
not (to.domain == "recipient.test")
```

The two also differ when the field is missing. A message without an `X-App` header does not match `header["X-App"] != "billing"`, because there is no value to compare. It does match `not (header["X-App"] == "billing")`.

The query editor warns you when you use `!=` on one of these fields.

## Validate a query

The editor in the web interface checks your query as you type. Scripts can use the API with any user's token:

```bash
curl --silent --request POST "${SANDPOST_URL}/api/v1/query/validate" \
  --header "authorization: Bearer ${TOKEN}" \
  --header 'content-type: application/json' \
  --data '{"query":"subject contains"}'
```

The response says what is wrong and where:

```json
{
  "valid": false,
  "error": {
    "message": "expected string, number, or boolean literal",
    "position": 16
  }
}
```

`position` counts bytes from the start of the query, beginning at 0.

| Message | Common cause |
| --- | --- |
| `unknown field` | A typing error, or a field that does not exist, such as `bcc` |
| `expected comparison operator` | `has_attachments` without `== true` |
| `operator and literal type do not match this field` | A date in quotes for `received_at`, or `>` on an address |
| `unexpected token` | A unit after a number, such as `5MB` |
| `unexpected character` | A single `=`, or a comment |
| `unterminated string` | A missing closing quote |

## Limits

A query can have at most 16 KiB (16,384 bytes), 4,096 tokens (words, values and symbols) and 64 levels of nesting (parentheses and `not`). The search box accepts up to 1,024 characters.

Results are always exact. On a large instance, very short text and queries that only exclude things can be slower. Add a specific condition, such as a sender or a longer word, to make them faster.
