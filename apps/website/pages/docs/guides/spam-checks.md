---
title: Spam checks
description: See how SpamAssassin and Rspamd score a captured email, and which rules raise its score.
---

# Spam checks

A spam check shows how a spam filter scores an email before you send it to real people. Sandpost can use two engines, SpamAssassin and Rspamd. They run on the Sandpost server, so no email leaves it.

## Install an engine

The engines are not included in Sandpost. An Owner downloads them:

1. Open **Administration → Spam** and select an engine.
2. Choose a version and select **Download and activate**.

You can use one engine or both. SpamAssassin works on macOS, Linux and Windows. Rspamd works on macOS and Linux.

## Check an email

Open an email and select the **Spam** tab. Every active engine checks the email and shows its own result:

- **The score and the threshold.** The higher the score, the more the email looks like spam. From the threshold up, the engine considers it spam.
- **What affected the result.** The rules that matched and how much each one added or removed. Start with the ones that add the most.

Do not compare the scores of the two engines, because each one uses its own scale.

::: info The result can differ in real life
The check looks at the email as Sandpost received it. Real mail servers also consider the reputation of your server and the authentication of your domain, such as SPF and DKIM.
:::

## Use your own rules

In **Administration → Spam**, open an engine and select the **Rules** tab. It shows the folders for your rules, in the format of that engine. Put your files there: they count from the next check, together with the default rules. For SpamAssassin, a file `my-rules.cf` can contain:

```text
body MY_RULE /limited offer/i
score MY_RULE 3.5
```

::: warning Rules can run code
Only people that you trust must be able to write to these folders.
:::

To change where engines and rules come from, see [All settings](../configuration/reference.md#spam-check).
