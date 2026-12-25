//! Header extraction: every header line, decoded where possible and unfolded.
use crate::{MimeError, normalize_mailbox};
use mail_parser::{Header, HeaderForm, HeaderName, Message as ParsedMessage};
use sandpost_core::Mailbox;
use std::collections::BTreeMap;

/// Collect the root part's headers by lowercase name, keeping repeated values in order.
///
/// The decoded text is preferred; otherwise the raw value is kept with invalid UTF-8 replaced, so
/// no header line is dropped.
pub(crate) fn collect_headers(parsed: &ParsedMessage<'_>) -> BTreeMap<String, Vec<String>> {
    let mut headers = BTreeMap::<String, Vec<String>>::new();
    for header in parsed.headers() {
        headers
            .entry(header.name().as_str().to_ascii_lowercase())
            .or_default()
            .push(unfold_header(&header_text(&header)));
    }
    headers
}

/// Read one header line as text according to how its name is interpreted.
///
/// Message identifiers keep the last identifier without angle brackets. Address and content-type
/// fields keep their written syntax. Every other field is decoded as unstructured text, also when
/// the parser has a structured form for it, such as Date, Received and the List fields.
fn header_text(header: &Header<'_>) -> String {
    let decoded = match header.name() {
        HeaderName::MessageId
        | HeaderName::InReplyTo
        | HeaderName::References
        | HeaderName::ResentMessageId
        | HeaderName::ContentId => header.value().as_text().map(str::to_owned),
        HeaderName::From
        | HeaderName::Sender
        | HeaderName::ReplyTo
        | HeaderName::To
        | HeaderName::Cc
        | HeaderName::Bcc
        | HeaderName::ResentFrom
        | HeaderName::ResentSender
        | HeaderName::ResentTo
        | HeaderName::ResentCc
        | HeaderName::ResentBcc
        | HeaderName::ContentType
        | HeaderName::ContentDisposition => None,
        _ => header
            .parse_as(HeaderForm::Text)
            .value()
            .as_text()
            .map(str::to_owned),
    };
    decoded.unwrap_or_else(|| String::from_utf8_lossy(header.raw_value()).into_owned())
}

/// Replace folded header line breaks with spaces and trim surrounding whitespace.
fn unfold_header(header_value: &str) -> String {
    let mut unfolded_value = String::with_capacity(header_value.len());
    let mut characters = header_value.chars().peekable();
    while let Some(character) = characters.next() {
        if character == '\r' && characters.peek() == Some(&'\n') {
            characters.next();
            while matches!(characters.peek(), Some(' ' | '\t')) {
                characters.next();
            }
            unfolded_value.push(' ');
        } else {
            unfolded_value.push(character);
        }
    }
    unfolded_value.trim().to_owned()
}

/// Extract all instances of an address header, retaining quoted local parts and flattening groups.
pub(crate) fn header_mailboxes(
    parsed: &ParsedMessage<'_>,
    header_name: HeaderName<'_>,
) -> Result<Vec<Mailbox>, MimeError> {
    let mut mailboxes = Vec::new();
    for header in parsed.headers().all(header_name) {
        let value = String::from_utf8_lossy(header.raw_value());
        // The dependency treats an unbracketed quoted local part as a display name.
        // Supplying equivalent angle-address syntax fixes extraction without changing stored bytes.
        let value = format!("{}\r\n", bracket_quoted_addresses(&unfold_header(&value)));
        let addresses = HeaderForm::Addresses.parse(value.as_bytes());
        if let Some(addresses) = addresses.value().as_address() {
            for address in addresses
                .mailboxes()
                .filter_map(|mailbox| mailbox.address())
            {
                mailboxes.push(normalize_mailbox(address)?);
            }
        }
    }
    Ok(mailboxes)
}

/// Wrap bare quoted addr-specs within lists and groups while leaving display-name syntax intact.
fn bracket_quoted_addresses(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut start = 0;
    let mut quoted = false;
    let mut escaped = false;
    let mut comment_depth = 0usize;
    let mut brackets = 0usize;
    for (index, character) in value.char_indices() {
        if escaped {
            escaped = false;
            continue;
        }
        match character {
            '\\' if quoted || comment_depth > 0 => escaped = true,
            '"' if comment_depth == 0 => quoted = !quoted,
            '(' if !quoted => comment_depth += 1,
            ')' if !quoted && comment_depth > 0 => comment_depth -= 1,
            '<' | '[' if !quoted && comment_depth == 0 => brackets += 1,
            '>' | ']' if !quoted && comment_depth == 0 => brackets = brackets.saturating_sub(1),
            ',' | ':' | ';' if !quoted && comment_depth == 0 && brackets == 0 => {
                append_address_segment(&mut result, &value[start..index]);
                result.push(character);
                start = index + character.len_utf8();
            }
            _ => {}
        }
    }
    append_address_segment(&mut result, &value[start..]);
    result
}

/// Use the normalizer to distinguish a quoted mailbox from a quoted display name.
fn append_address_segment(result: &mut String, segment: &str) {
    let candidate = without_address_comments(segment);
    let candidate = candidate.trim();
    if candidate.starts_with('"') && normalize_mailbox(candidate).is_ok() {
        result.push('<');
        result.push_str(candidate);
        result.push('>');
    } else {
        result.push_str(segment);
    }
}

/// Remove nested CFWS comments outside quoted strings for addr-spec recognition.
fn without_address_comments(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut quoted = false;
    let mut escaped = false;
    let mut depth = 0usize;
    for character in value.chars() {
        if escaped {
            if depth == 0 {
                result.push(character);
            }
            escaped = false;
            continue;
        }
        match character {
            '\\' if quoted || depth > 0 => {
                escaped = true;
                if depth == 0 {
                    result.push(character);
                }
            }
            '"' if depth == 0 => {
                quoted = !quoted;
                result.push(character);
            }
            '(' if !quoted => depth += 1,
            ')' if !quoted && depth > 0 => depth -= 1,
            _ if depth == 0 => result.push(character),
            _ => {}
        }
    }
    result
}
