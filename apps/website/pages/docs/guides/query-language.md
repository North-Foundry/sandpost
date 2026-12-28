---
title: Query language
description: Write queries that find mail by sender, recipient, subject, headers, size or date.
---

# Query language

This page shows you how to write a query, and lists every field and operator. You use the same language in the search box, smart folders, [scopes](./scopes.md), personal filters, [Personas](./personas.md) and the API.

A query compares a **field** with a **value**:

```text
from.domain == "shop.test"
```

Combine comparisons with `and`, `or` and `not`:

```text
from.domain == "shop.test" and subject contains "Reset your password"
```

## Syntax

- Put text in double or single quotes: `"billing"` or `'billing'`.
- Inside quotes, `\n`, `\r` and `\t` mean new line, carriage return and tab. Before any other character, the backslash is removed, so `\"` gives a quote.
- Write numbers as whole numbers, without units or separators: `5000000`, not `5MB`.
- `true` and `false` are values for `has_attachments`. They are also complete queries, except in the search box, which looks for the word instead. An empty query matches everything.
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

## Addresses

Address fields ignore upper and lower case. Each one also has a `.domain`, such as `from.domain` or `envelope.to.domain`. The full name also works: `from.address` is the same as `from`.

<ReferenceEntry type="List of text">
<template #title>

### `from`

</template>

The `From` header.

```text
from == "dev@shop.test"
```

</ReferenceEntry>

<ReferenceEntry type="List of text">
<template #title>

### `to, cc`

</template>

The `To` and `Cc` headers.

```text
to.domain == "example.test"
```

</ReferenceEntry>

<ReferenceEntry type="Text, can be missing">
<template #title>

### `envelope.from`

</template>

The sender given to the SMTP server.

```text
envelope.from == "bounce@shop.test"
```

</ReferenceEntry>

<ReferenceEntry type="List of text">
<template #title>

### `envelope.to`

</template>

The recipients given to the SMTP server. This includes Bcc recipients.

```text
envelope.to == "customer@example.test"
```

</ReferenceEntry>

### Envelope or header?

The **envelope** is what the application tells the SMTP server. The **headers** are part of the message. They are often the same, but not always.

Use `envelope.to` to find who a message was really sent to. Bcc recipients do not appear in `to` or `cc`, and there is no `bcc` field.

## Message content

<ReferenceEntry type="List of text">
<template #title>

### `content`

</template>

The subject, the body, all addresses, the `Message-ID`, and header names and values, together. Upper and lower case do not matter. Attachment file names are not included.

```text
content contains "order-4711"
```

</ReferenceEntry>

<ReferenceEntry type="Text">
<template #title>

### `subject`

</template>

The subject. Upper and lower case matter: `subject contains "reset"` does not find "Reset your password". To ignore case, use `content`.

```text
subject contains "password"
```

</ReferenceEntry>

<ReferenceEntry type="Text">
<template #title>

### `text, html`

</template>

The plain-text body, and the source of the HTML body. Upper and lower case matter. If a message has only one of the two, Sandpost creates the other from it.

```text
text contains "Hello Ada"
```

</ReferenceEntry>

<ReferenceEntry type="List of text">
<template #title>

### `header["name"]` {#header}

</template>

Every value of one header. Upper and lower case matter in the value, but not in the name.

```text
header["X-App"] == "billing"
```

</ReferenceEntry>

<ReferenceEntry type="Text, can be missing">
<template #title>

### `message_id`

</template>

The `Message-ID` header, without `<` and `>`. Upper and lower case matter.

```text
message_id == "4711@shop.test"
```

</ReferenceEntry>

Where case does not matter, this is true only for the letters A to Z: `é` and `É` are always different.

## Date, size and attachments

<ReferenceEntry type="Number">
<template #title>

### `received_at`

</template>

When Sandpost received the message, in Unix seconds (UTC). This example finds mail since 1 October 2026.

```text
received_at >= 1790812800
```

</ReferenceEntry>

<ReferenceEntry type="Number">
<template #title>

### `size`

</template>

The size of the message in bytes.

```text
size > 5000000
```

</ReferenceEntry>

<ReferenceEntry type="Number">
<template #title>

### `attachment_count`

</template>

The number of attachments.

```text
attachment_count >= 2
```

</ReferenceEntry>

<ReferenceEntry type="True or false">
<template #title>

### `has_attachments`

</template>

Whether the message has attachments. It always needs a comparison.

```text
has_attachments == true
```

</ReferenceEntry>

## Operators

<ReferenceEntry type="All fields">
<template #title>

### `==, !=` {#equal}

</template>

Equal, and not equal. With `!=`, read [Exclude a value from a list](#exclude-a-value-from-a-list) first.

```text
subject == "Reset your password"
```

</ReferenceEntry>

<ReferenceEntry type="Text">
<template #title>

### `contains`

</template>

The value appears somewhere in the text.

```text
subject contains "password"
```

</ReferenceEntry>

<ReferenceEntry type="Text">
<template #title>

### `starts_with, ends_with`

</template>

The text starts or ends with the value.

```text
subject starts_with "Reset"
```

</ReferenceEntry>

<ReferenceEntry type="Text">
<template #title>

### `matches`

</template>

The whole text matches a [pattern](#patterns).

```text
to matches "*@example.test"
```

</ReferenceEntry>

<ReferenceEntry type="Numbers, and text except addresses">
<template #title>

### `>, >=, <, <=` {#order}

</template>

Greater or less than. Text is compared in character order.

```text
size <= 1024
```

</ReferenceEntry>

## Patterns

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

### Common errors

- **Text without quotes:** write `subject == "Reset"`, not `subject == Reset`.
- **A single equal sign:** write `subject == "Reset"`, not `subject = "Reset"`.
- **A number with a unit:** write `size > 5000000`, not `size > 5MB`.
- **A field without a comparison:** write `has_attachments == true`, not `has_attachments`.
- **A date in quotes:** write `received_at > 1790812800`, not `received_at > "2026-10-01"`.
- **A field that does not exist:** there is no `bcc`. Use `envelope.to`.

## Limits

A query can have at most 16 KiB (16,384 bytes), 4,096 tokens (words, values and symbols) and 64 levels of nesting (parentheses and `not`). The search box accepts up to 1,024 characters.

Results are always exact. On a large instance, very short text and queries that only exclude things can be slower. Add a specific condition, such as a sender or a longer word, to make them faster.
