//! Searching and reading captured mail.
use super::{ToolContext, ToolResult, untrusted_json};
use crate::error::ToolError;
use rmcp::model::ContentBlock;
use sandpost_application::{AuthorizedApplication, MessageSummary, QueryOptions};
use sandpost_core::{
    Attachment, ImapFolderIdentifier, Mailbox, MessageIdentifier, MessageSequence, ViewIdentifier,
};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

/// Messages returned by a search that does not choose a limit.
const DEFAULT_SEARCH_LIMIT: usize = 20;
/// Characters of each body returned at once.
const BODY_CHARACTERS: usize = 40_000;
/// Bytes of source returned at once, unless fewer are asked for.
const SOURCE_BYTES: usize = 48 * 1024;
/// Bytes of a text attachment that are returned.
const TEXT_ATTACHMENT_BYTES: usize = 64 * 1024;
/// Largest image attachment that is returned.
const IMAGE_ATTACHMENT_BYTES: usize = 2 * 1024 * 1024;

/// Where a search looks.
#[derive(Clone, Copy, Default, PartialEq, Eq, Deserialize, JsonSchema)]
#[serde(rename_all = "snake_case")]
pub(super) enum MailboxChoice {
    /// Everything outside the Trash.
    #[default]
    All,
    /// Mail not filed in a folder.
    Inbox,
    Trash,
}

/// Input of `search_messages`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct SearchInput {
    /// Only messages matching this query.
    query: Option<String>,
    /// Where to look; everything outside the Trash by default.
    #[serde(default)]
    mailbox: MailboxChoice,
    /// Only messages in this folder, from list_mailboxes.
    #[schemars(with = "Option<String>")]
    folder_id: Option<ImapFolderIdentifier>,
    /// Only messages in this view, from list_mailboxes.
    #[schemars(with = "Option<String>")]
    view_id: Option<ViewIdentifier>,
    /// `next_before` of the previous page, to continue with older messages.
    before: Option<u64>,
    /// Messages to return, 1 to 100; 20 by default.
    limit: Option<usize>,
}

/// A message in a list.
#[derive(Serialize)]
pub(super) struct ListedMessage {
    id: MessageIdentifier,
    subject: String,
    from: Vec<String>,
    to: Vec<String>,
    /// Addresses the message was delivered to, Bcc included.
    envelope_to: Vec<String>,
    preview: String,
    received_at: i64,
    seen: bool,
    flagged: bool,
    size: u64,
    attachment_count: u64,
}

impl From<MessageSummary> for ListedMessage {
    /**
     * Keep what identifies and describes a message, with plain addresses.
     */
    fn from(summary: MessageSummary) -> Self {
        Self {
            id: summary.identifier,
            subject: summary.subject,
            from: addresses(summary.from),
            to: addresses(summary.to),
            envelope_to: addresses(summary.envelope_to),
            preview: summary.preview,
            received_at: summary.received_at,
            seen: summary.seen,
            flagged: summary.flags.flagged,
            size: summary.size,
            attachment_count: summary.attachment_count,
        }
    }
}

/**
 * Keep only the addresses of mailboxes.
 */
fn addresses(mailboxes: Vec<Mailbox>) -> Vec<String> {
    mailboxes
        .into_iter()
        .map(|mailbox| mailbox.address)
        .collect()
}

/// Result of `search_messages`.
#[derive(Serialize)]
struct SearchOutput {
    /// Position after the newest visible message, whatever the filters.
    cursor: u64,
    next_before: Option<u64>,
    messages: Vec<ListedMessage>,
}

/**
 * Return the position of the newest visible message, or zero without any.
 */
async fn newest_position(access: &AuthorizedApplication) -> Result<u64, ToolError> {
    Ok(access
        .query_messages(QueryOptions {
            limit: 1,
            ..QueryOptions::default()
        })
        .await?
        .first()
        .map_or(0, |message| message.sequence.0))
}

/**
 * List messages, with the position to wait from.
 */
pub(super) async fn search_messages(context: ToolContext, input: SearchInput) -> ToolResult {
    if (input.folder_id.is_some() || input.view_id.is_some())
        && (input.mailbox != MailboxChoice::All
            || (input.folder_id.is_some() && input.view_id.is_some()))
    {
        return Err(ToolError::new(
            "choose only one of mailbox, folder_id and view_id",
        ));
    }
    let limit = input.limit.unwrap_or(DEFAULT_SEARCH_LIMIT);
    let options = QueryOptions {
        view_identifier: input.view_id,
        query: input.query,
        before: input.before.map(MessageSequence),
        limit,
    };
    // Mail is searchable a moment after it is stored; without this wait the cursor could precede
    // mail that already arrived.
    context.searchable().await?;
    // The cursor comes first: mail arriving in between is then reported twice, never missed.
    let cursor = newest_position(&context.access).await?;
    let messages = match (input.mailbox, input.folder_id) {
        (_, Some(folder)) => {
            context
                .access
                .query_web_mailbox(options, Some(folder))
                .await?
        }
        (MailboxChoice::All, None) => context.access.query_messages(options).await?,
        (MailboxChoice::Inbox, None) => context.access.query_web_mailbox(options, None).await?,
        (MailboxChoice::Trash, None) => context.access.query_web_trash(options).await?,
    };
    untrusted_json(SearchOutput {
        cursor,
        next_before: messages
            .last()
            .filter(|_| messages.len() == limit)
            .map(|message| message.sequence.0),
        messages: messages.into_iter().map(ListedMessage::from).collect(),
    })
}

/// Input of `get_message`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct MessageInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
    /// Also return the HTML body.
    #[serde(default)]
    include_html: bool,
    /// Also return every header.
    #[serde(default)]
    include_headers: bool,
    /// `next_body_offset` of the previous part, to continue long bodies.
    #[serde(default)]
    body_offset: usize,
}

/// An attachment in a message.
#[derive(Serialize)]
struct ListedAttachment {
    index: usize,
    #[serde(flatten)]
    attachment: Attachment,
}

/// Result of `get_message`.
#[derive(Serialize)]
struct MessageOutput {
    id: MessageIdentifier,
    subject: String,
    from: Vec<String>,
    to: Vec<String>,
    cc: Vec<String>,
    envelope_from: Option<String>,
    envelope_to: Vec<String>,
    /// The Message-ID header.
    message_id: Option<String>,
    received_at: i64,
    size: u64,
    /// Whether the message itself contains HTML; otherwise `html` is generated from its text.
    has_html: bool,
    links: Vec<String>,
    attachments: Vec<ListedAttachment>,
    #[serde(skip_serializing_if = "Option::is_none")]
    headers: Option<BTreeMap<String, Vec<String>>>,
    text: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    html: Option<String>,
    next_body_offset: Option<usize>,
}

/**
 * Take one part of a body, reporting whether more follows.
 */
fn body_part(body: &str, offset: usize) -> (String, bool) {
    let mut characters = body.chars().skip(offset);
    let part = characters.by_ref().take(BODY_CHARACTERS).collect();
    (part, characters.next().is_some())
}

/**
 * Read a message's facts, bodies and links.
 */
pub(super) async fn get_message(context: ToolContext, input: MessageInput) -> ToolResult {
    let message = context.access.get_message(input.message_id).await?;
    let links = context.access.get_link_check(input.message_id).await?.urls;
    let facts = message.facts;
    let (text, more_text) = body_part(&facts.text, input.body_offset);
    let (html, more_html) = if input.include_html {
        let (html, more) = body_part(&facts.markup_body, input.body_offset);
        (Some(html), more)
    } else {
        (None, false)
    };
    untrusted_json(MessageOutput {
        id: message.identifier,
        subject: facts.subject,
        from: addresses(facts.from),
        to: addresses(facts.to),
        cc: addresses(facts.carbon_copy),
        envelope_from: facts.envelope_from.map(|mailbox| mailbox.address),
        envelope_to: addresses(facts.envelope_to),
        message_id: facts.message_identifier,
        received_at: facts.received_at,
        size: facts.size,
        has_html: !message.markup_generated,
        links,
        attachments: message
            .attachments
            .into_iter()
            .enumerate()
            .map(|(index, attachment)| ListedAttachment { index, attachment })
            .collect(),
        headers: input.include_headers.then_some(facts.headers),
        text,
        html,
        next_body_offset: (more_text || more_html).then(|| input.body_offset + BODY_CHARACTERS),
    })
}

/// Input of `get_message_source`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct SourceInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
    /// First byte to return; the start by default.
    #[serde(default)]
    offset: usize,
    /// Most bytes to return, at most 49152.
    length: Option<usize>,
}

/// Result of `get_message_source`.
#[derive(Serialize)]
struct SourceOutput {
    size: usize,
    offset: usize,
    next_offset: Option<usize>,
    source: String,
}

/**
 * Choose where a part of a source ends, moving back rather than splitting a UTF-8 character.
 */
fn source_end(source: &[u8], offset: usize, length: usize) -> usize {
    let limit = offset.saturating_add(length).min(source.len());
    if limit == source.len() {
        return limit;
    }
    (limit.saturating_sub(3)..=limit)
        .rev()
        .find(|end| source[*end] & 0xC0 != 0x80)
        .filter(|end| *end > offset)
        .unwrap_or(limit)
}

/**
 * Read a part of the original source.
 */
pub(super) async fn get_message_source(context: ToolContext, input: SourceInput) -> ToolResult {
    let length = input.length.unwrap_or(SOURCE_BYTES);
    if !(1..=SOURCE_BYTES).contains(&length) {
        return Err(ToolError::new(format!(
            "length must be between 1 and {SOURCE_BYTES}"
        )));
    }
    let source = context.access.get_raw_message(input.message_id).await?;
    if input.offset > source.len() {
        return Err(ToolError::new(format!(
            "offset is beyond the end of the source, which has {} bytes",
            source.len()
        )));
    }
    let end = source_end(&source, input.offset, length);
    untrusted_json(SourceOutput {
        size: source.len(),
        offset: input.offset,
        next_offset: (end < source.len()).then_some(end),
        source: String::from_utf8_lossy(&source[input.offset..end]).into_owned(),
    })
}

/// Input of `get_attachment`.
#[derive(Deserialize, JsonSchema)]
#[serde(deny_unknown_fields)]
pub(super) struct AttachmentInput {
    #[schemars(with = "String")]
    message_id: MessageIdentifier,
    /// Position in the attachment list of get_message, from 0.
    index: usize,
}

/// Result of `get_attachment`, next to an image block for images.
#[derive(Serialize)]
struct AttachmentOutput {
    #[serde(flatten)]
    listed: ListedAttachment,
    /// How the content is returned: `text`, `image` or `omitted`.
    content: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    truncated: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    text: Option<String>,
}

/**
 * Recognize the image formats models accept from their first bytes.
 *
 * The declared type is chosen by the sender, and clients reject images that do not match it.
 */
fn image_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        Some("image/png")
    } else if bytes.starts_with(b"\xFF\xD8\xFF") {
        Some("image/jpeg")
    } else if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        Some("image/gif")
    } else if bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP") {
        Some("image/webp")
    } else {
        None
    }
}

/**
 * Report whether a declared content type is readable as text.
 */
fn is_text(content_type: &str) -> bool {
    let kind = content_type
        .split(';')
        .next()
        .unwrap_or_default()
        .trim()
        .to_ascii_lowercase();
    kind.starts_with("text/")
        || kind.ends_with("+xml")
        || kind.ends_with("+json")
        || matches!(
            kind.as_str(),
            "application/json" | "application/xml" | "application/javascript"
        )
}

/**
 * Read an attachment's text or image, or only its description.
 */
pub(super) async fn get_attachment(context: ToolContext, input: AttachmentInput) -> ToolResult {
    let message = context.access.get_message(input.message_id).await?;
    let attachment = message
        .attachments
        .into_iter()
        .nth(input.index)
        .ok_or_else(|| ToolError::new("the message has no attachment with this index"))?;
    let bytes = context
        .access
        .get_attachment(input.message_id, input.index)
        .await?;
    let text = is_text(&attachment.content_type);
    let image = image_type(&bytes).filter(|_| bytes.len() <= IMAGE_ATTACHMENT_BYTES);
    let mut output = AttachmentOutput {
        listed: ListedAttachment {
            index: input.index,
            attachment,
        },
        content: "omitted",
        truncated: None,
        text: None,
    };
    if let Some(content_type) = image {
        output.content = "image";
        let mut blocks = untrusted_json(output)?;
        blocks.push(ContentBlock::image(
            encodify::base64::STANDARD.encode(&bytes),
            content_type,
        ));
        return Ok(blocks);
    }
    if text {
        let end = source_end(&bytes, 0, TEXT_ATTACHMENT_BYTES);
        output.content = "text";
        output.truncated = Some(end < bytes.len());
        output.text = Some(String::from_utf8_lossy(&bytes[..end]).into_owned());
    }
    untrusted_json(output)
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * Parts of a source never split a character, always advance, and together cover it all.
     */
    #[test]
    fn source_parts_respect_characters_and_always_advance() {
        let source = "aé€😀z".as_bytes();
        for length in 1..=source.len() {
            let mut offset = 0;
            while offset < source.len() {
                let end = source_end(source, offset, length);
                assert!(end > offset, "length {length} at {offset}");
                if length >= 4 {
                    assert!(std::str::from_utf8(&source[offset..end]).is_ok());
                }
                offset = end;
            }
        }
    }

    /**
     * Bodies are split by characters, with a hint only when more follows.
     */
    #[test]
    fn bodies_are_split_by_characters() {
        let body = "é".repeat(BODY_CHARACTERS + 1);
        let (first, more) = body_part(&body, 0);
        assert_eq!((first.chars().count(), more), (BODY_CHARACTERS, true));
        let (rest, more) = body_part(&body, BODY_CHARACTERS);
        assert_eq!((rest.as_str(), more), ("é", false));
        assert_eq!(body_part(&body, usize::MAX), (String::new(), false));
    }

    /**
     * Images are recognized by content, so a mislabelled file is never returned as an image.
     */
    #[test]
    fn images_are_recognized_by_content() {
        assert_eq!(image_type(b"\x89PNG\r\n\x1a\nrest"), Some("image/png"));
        assert_eq!(image_type(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(image_type(b"RIFF"), None);
        assert_eq!(image_type(b"<html>"), None);
        assert!(is_text("Text/Plain; charset=utf-8"));
        assert!(is_text("image/svg+xml"));
        assert!(!is_text("application/pdf"));
    }
}
