//! Shared MIME interpretation for message facts, attachment metadata and downloads.
use crate::MimeError;
use mail_parser::{
    Charset, HeaderForm, HeaderName, Message, MessageParser, MessagePart, PartId, PartKind,
};
use std::{
    borrow::Cow,
    collections::{BTreeMap, BTreeSet},
};

/// Containers and embedded messages opened below each other; deeper ones stay opaque attachments.
const MAXIMUM_NESTING_DEPTH: usize = 1024;

/// Parsed MIME view together with the unchanged source, the synthetic delimiter offset mapping and
/// the receiver's own selection of bodies and attachments.
///
/// The dependency's view is read-only, so parts that the receiver treats as opaque binary data are
/// recorded here. Read part types through [`Self::kind`] and [`Self::multipart_subtype`], which
/// apply that rule.
pub(crate) struct CapturedMessage<'a> {
    message: Message<'a>,
    original: &'a [u8],
    insertions: Vec<(usize, usize)>,
    opaque_parts: BTreeSet<PartId>,
    displayed_text_parts: BTreeSet<PartId>,
    pub(crate) text_body: Vec<PartId>,
    pub(crate) html_body: Vec<PartId>,
    pub(crate) attachments: Vec<PartId>,
}

impl<'a> std::ops::Deref for CapturedMessage<'a> {
    type Target = Message<'a>;
    /// Expose the parser view without copying its owned header and body values.
    fn deref(&self) -> &Self::Target {
        &self.message
    }
}

impl CapturedMessage<'_> {
    /// Return the unchanged bytes captured before MIME boundary recovery.
    pub(crate) fn original_message(&self) -> &[u8] {
        self.original
    }

    /// Return the source body without synthetic recovery delimiters, before transfer decoding.
    pub(crate) fn original_body(&self, part: &MessagePart<'_>) -> &[u8] {
        original_body(self.original, &self.insertions, part)
    }

    /// Report whether a part is opaque: its transfer encoding or charset is not supported.
    pub(crate) fn is_opaque(&self, part: &MessagePart<'_>) -> bool {
        self.opaque_parts.contains(&part.id())
    }

    /// Return what a part contains, treating opaque parts as binary data.
    pub(crate) fn kind<'m>(&self, part: &MessagePart<'m>) -> PartKind<'m> {
        if self.is_opaque(part) {
            PartKind::Binary
        } else {
            part.kind()
        }
    }

    /// Return the subtype of a multipart whose children were interpreted.
    fn multipart_subtype<'m>(&self, part: &MessagePart<'m>) -> Option<&'m str> {
        matches!(self.kind(part), PartKind::Multipart)
            .then(|| part.content_type()?.subtype())
            .flatten()
    }

    /// List structurally reachable parts, excluding children of opaque multipart entities.
    ///
    /// Parts of nested messages belong to those messages and are not listed.
    pub(crate) fn reachable_parts(&self) -> BTreeSet<PartId> {
        let mut pending = vec![self.root_part()];
        let mut reachable = BTreeSet::new();
        while let Some(part) = pending.pop() {
            if reachable.insert(part.id()) && matches!(self.kind(&part), PartKind::Multipart) {
                pending.extend(part.children());
            }
        }
        reachable
    }
}

/// Translate a parser-view position back to the unchanged captured byte position.
fn original_offset(position: usize, insertions: &[(usize, usize)]) -> usize {
    let mut removed = 0;
    for &(start, length) in insertions {
        if position <= start {
            break;
        }
        removed += (position - start).min(length);
    }
    position - removed
}

/// Map a part's parser-view body range to the original captured message.
fn original_body<'a>(
    original: &'a [u8],
    insertions: &[(usize, usize)],
    part: &MessagePart<'_>,
) -> &'a [u8] {
    let start = original_offset(part.offset_body() as usize, insertions);
    let view_end = part.offset_end() as usize;
    let mut end = original_offset(view_end, insertions);
    if insertions
        .iter()
        .any(|&(position, length)| view_end >= position && view_end <= position + length)
    {
        if original.get(end.saturating_sub(2)..end) == Some(b"\r\n") {
            end -= 2;
        } else if original.get(end.saturating_sub(1)..end) == Some(b"\n") {
            end -= 1;
        }
    }
    original.get(start..end).unwrap_or_default()
}

/// Parse a captured message and apply receiver rules not handled by the dependency.
pub(crate) fn parse_message(raw_message: &[u8]) -> Result<CapturedMessage<'_>, MimeError> {
    // Nested messages cost time proportional to the square of their depth, so depth stays bounded.
    // The capture size limit already bounds the number of parts.
    let parser = MessageParser::new()
        .unknown_headers(HeaderForm::Text)
        .max_depth(MAXIMUM_NESTING_DEPTH)
        .max_parts(usize::MAX);
    let (recovered, insertions) = crate::boundaries::recover_outer_boundaries(raw_message);
    let mut message = match recovered {
        Cow::Borrowed(original) => parser.parse(original),
        Cow::Owned(recovered) => parser.parse_owned(recovered),
    }
    // Text without any header field or blank line is captured as a message without a body.
    .or_else(|| (!raw_message.is_empty()).then(Message::default))
    .ok_or(MimeError::MissingHeaders)?;
    if let Some(normalized) = normalize_transfer_encoding_comments(&message) {
        message = parser
            .parse_owned(normalized)
            .ok_or(MimeError::MissingHeaders)?;
    }
    let mut captured = CapturedMessage {
        opaque_parts: opaque_parts(&message),
        displayed_text_parts: displayed_text_parts(&message),
        message,
        original: raw_message,
        insertions,
        text_body: Vec::new(),
        html_body: Vec::new(),
        attachments: Vec::new(),
    };
    select_body_representations(&mut captured);
    captured.attachments = attachment_parts(&captured);
    Ok(captured)
}

/// Find parts with unsupported transfer encodings or charsets, which the receiver keeps as binary data.
fn opaque_parts(message: &Message<'_>) -> BTreeSet<PartId> {
    message
        .root()
        .parts()
        .filter(|part| {
            let unknown_charset = part
                .content_type()
                .filter(|content_type| content_type.ctype() == "text")
                .and_then(|content_type| content_type.attribute("charset"))
                .is_some_and(|charset| Charset::from_label(charset.as_bytes()).is_none());
            !part.has_known_transfer_encoding() || unknown_charset
        })
        .map(|part| part.id())
        .collect()
}

/// Which body formats a container still accepts for its text parts.
#[derive(Clone, Copy)]
struct BodyFormats {
    in_alternative: bool,
    text: bool,
    html: bool,
}

/// Find the text and HTML parts that belong to the message body rather than to its attachments.
///
/// Every plain-text or HTML child of a `multipart/alternative` is a representation of the body,
/// whatever its name or disposition. Elsewhere a named text part or one marked as an attachment is
/// not displayed, and only the first child of a `multipart/related` is. Inside an alternative, a
/// container that already showed one format keeps later parts of the other format as attachments.
fn displayed_text_parts(message: &Message<'_>) -> BTreeSet<PartId> {
    let mut displayed = BTreeSet::new();
    let mut containers = BTreeMap::new();
    let mut root_formats = BodyFormats {
        in_alternative: false,
        text: true,
        html: true,
    };
    // Parts are listed in document order, so a container precedes its children.
    for part in message.root().parts() {
        let parent = part.parent();
        let formats = parent
            .and_then(|parent| containers.get_mut(&parent.id()))
            .unwrap_or(&mut root_formats);
        let is_html = match part.kind() {
            PartKind::Multipart => {
                let formats = BodyFormats {
                    in_alternative: formats.in_alternative
                        || part.is_content_type("multipart", "alternative"),
                    ..*formats
                };
                containers.insert(part.id(), formats);
                continue;
            }
            PartKind::Html => true,
            PartKind::Text
                if part.content_type().is_none() || part.is_content_type("text", "plain") =>
            {
                false
            }
            _ => continue,
        };
        if parent.is_some_and(|parent| parent.is_content_type("multipart", "alternative")) {
            displayed.insert(part.id());
            continue;
        }
        let is_first = parent.is_none_or(|parent| {
            parent
                .children()
                .next()
                .is_some_and(|child| child.id() == part.id())
        });
        let is_related =
            parent.is_some_and(|parent| parent.is_content_type("multipart", "related"));
        let is_named = part
            .content_type()
            .is_some_and(|content_type| content_type.has_attribute("name"));
        let is_marked_attachment = part
            .content_disposition()
            .is_some_and(|disposition| disposition.is_attachment());
        if is_marked_attachment || !(is_first || !is_related && !is_named) {
            continue;
        }
        if formats.in_alternative {
            if is_html {
                formats.text = false;
            } else {
                formats.html = false;
            }
        }
        if if is_html { formats.html } else { formats.text } {
            displayed.insert(part.id());
        }
    }
    displayed
}

/// Select supported text and HTML body parts, using the available form for both representations.
fn select_body_representations(captured: &mut CapturedMessage<'_>) {
    let mut text = body_parts(captured, false);
    let mut html = body_parts(captured, true);
    // Keep the dependency's useful text/HTML conversion when only one representation exists.
    if text.is_empty() {
        text.clone_from(&html);
    }
    if html.is_empty() {
        html.clone_from(&text);
    }
    captured.text_body = text;
    captured.html_body = html;
}

/// List reachable non-body attachments in document order.
///
/// Media, other binary data and nested messages are always attachments, also when a client can show
/// them inside the message. Attachment positions are stored with captured messages, so this list
/// must not follow the dependency's RFC 8621 selection.
fn attachment_parts(captured: &CapturedMessage<'_>) -> Vec<PartId> {
    let reachable = captured.reachable_parts();
    // Related resources are attachments; the selected body root ignores its disposition.
    let related_resources: BTreeSet<PartId> = captured
        .root()
        .parts()
        .filter(|part| captured.multipart_subtype(part) == Some("related"))
        .flat_map(|part| {
            let root = related_root_part(captured, &part);
            part.children()
                .map(|child| child.id())
                .filter(move |child| Some(*child) != root)
        })
        .collect();
    captured
        .root()
        .parts()
        .filter(|part| match captured.kind(part) {
            PartKind::Multipart => false,
            PartKind::Text | PartKind::Html => {
                !captured.displayed_text_parts.contains(&part.id())
                    || related_resources.contains(&part.id())
            }
            _ => true,
        })
        .map(|part| part.id())
        .filter(|id| {
            reachable.contains(id)
                && !captured.text_body.contains(id)
                && !captured.html_body.contains(id)
        })
        .collect()
}

/// Remove MIME comments from actual transfer-encoding fields in a view with unchanged offsets.
///
/// The dependency ignores a comment after the token, but not one before it.
fn normalize_transfer_encoding_comments(parsed: &Message<'_>) -> Option<Vec<u8>> {
    let mut normalized = None;
    for part in parsed.root().parts() {
        for header in part.headers().all(HeaderName::ContentTransferEncoding) {
            let Some(value) = header.value().as_text() else {
                continue;
            };
            if !value.contains('(') {
                continue;
            }
            let Some(token) = transfer_encoding_token(value) else {
                continue;
            };
            if !is_supported_transfer_encoding(&token) {
                continue;
            }
            let bytes = normalized.get_or_insert_with(|| parsed.raw().to_vec());
            let Some(range) =
                bytes.get_mut(header.offset_start() as usize..header.offset_end() as usize)
            else {
                continue;
            };
            for byte in range.iter_mut() {
                if !matches!(byte, b'\r' | b'\n') {
                    *byte = b' ';
                }
            }
            // A folded first line can be empty; place the token in the first contiguous space run.
            if let Some(start) = range
                .windows(token.len())
                .enumerate()
                .find(|(start, window)| {
                    (*start == 0 || range[*start - 1] != b'\n')
                        && window.iter().all(|byte| *byte == b' ')
                })
                .map(|(start, _)| start)
            {
                range[start..start + token.len()].copy_from_slice(token.as_bytes());
            }
        }
    }
    normalized
}

/// Recognize the RFC 2045 transfer encodings that the receiver decodes or keeps as they are.
fn is_supported_transfer_encoding(token: &str) -> bool {
    ["7bit", "8bit", "binary", "base64", "quoted-printable"]
        .iter()
        .any(|known| token.eq_ignore_ascii_case(known))
}

/// Strip nested MIME comments and surrounding whitespace from a transfer encoding token.
pub(crate) fn transfer_encoding_token(value: &str) -> Option<String> {
    let mut token = String::new();
    let mut depth = 0usize;
    let mut escaped = false;
    for character in value.chars() {
        if escaped {
            escaped = false;
            continue;
        }
        match character {
            '\\' if depth > 0 => escaped = true,
            '(' => depth += 1,
            ')' if depth > 0 => depth -= 1,
            _ if depth == 0 => token.push(character),
            _ => {}
        }
    }
    (depth == 0 && !escaped).then(|| token.trim().to_owned())
}

/// Select actual body representations, choosing the last supported alternative and the related root.
fn body_parts(captured: &CapturedMessage<'_>, html: bool) -> Vec<PartId> {
    let part_count = captured.parts().len();
    let mut related_roots = vec![false; part_count];
    for part in captured.root().parts() {
        if !matches!(captured.kind(&part), PartKind::Multipart) {
            continue;
        }
        if captured.multipart_subtype(&part) == Some("related") {
            if let Some(root) = related_root_part(captured, &part) {
                related_roots[root as usize] = true;
            }
        } else if related_roots[part.id() as usize] {
            for child in part.children() {
                related_roots[child.id() as usize] = true;
            }
        }
    }
    let mut selected = vec![Vec::new(); part_count];
    // The parser numbers parents before their children. Consume child selections in reverse
    // order, avoiding recursion and repeated copies for deeply nested untrusted messages.
    let parts: Vec<MessagePart<'_>> = captured.root().parts().collect();
    for part in parts.iter().rev() {
        let id = part.id() as usize;
        selected[id] = match captured.kind(part) {
            PartKind::Text
                if !html
                    && (related_roots[id]
                        || captured.displayed_text_parts.contains(&part.id())) =>
            {
                vec![part.id()]
            }
            PartKind::Html
                if html
                    && (related_roots[id]
                        || captured.displayed_text_parts.contains(&part.id())) =>
            {
                vec![part.id()]
            }
            PartKind::Multipart => match captured.multipart_subtype(part) {
                Some("alternative") => part
                    .children()
                    .rev()
                    .map(|child| child.id() as usize)
                    .find(|child| !selected[*child].is_empty())
                    .map(|child| std::mem::take(&mut selected[child]))
                    .unwrap_or_default(),
                Some("related") => related_root_part(captured, part)
                    .map(|child| std::mem::take(&mut selected[child as usize]))
                    .unwrap_or_default(),
                _ => part
                    .children()
                    .flat_map(|child| std::mem::take(&mut selected[child.id() as usize]))
                    .collect(),
            },
            _ => Vec::new(),
        };
    }
    selected.into_iter().next().unwrap_or_default()
}

/// Resolve a multipart/related start parameter, defaulting to its first child.
fn related_root_part(captured: &CapturedMessage<'_>, part: &MessagePart<'_>) -> Option<PartId> {
    if !matches!(captured.kind(part), PartKind::Multipart) {
        return None;
    }
    if let Some(start) = part
        .content_type()
        .and_then(|content_type| content_type.attribute("start"))
    {
        let start = start.trim().trim_start_matches('<').trim_end_matches('>');
        part.children()
            .find(|child| child.content_id() == Some(start))
            .map(|child| child.id())
    } else {
        part.children().next().map(|child| child.id())
    }
}
