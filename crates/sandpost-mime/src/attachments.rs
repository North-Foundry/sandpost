//! Attachment transfer decoding shared by downloads, decoded sizes and content hashes.
use crate::{MimeError, ParsedMessage, parsing::CapturedMessage};
use mail_parser::{Encoding, MessagePart, PartKind};
use sandpost_core::Attachment;
use sha2::{Digest, Sha256};
use std::borrow::Cow;

/// Return an attachment's original octets after MIME transfer decoding.
///
/// `index` follows the parser's attachment order. Text charset conversion is never applied;
/// a base64 body with bytes outside its alphabet is returned as written.
/// For several reads from the same message, retain a [`ParsedMessage`] instead.
pub fn attachment_bytes(raw_message: &[u8], index: usize) -> Result<Vec<u8>, MimeError> {
    ParsedMessage::parse(raw_message)?.attachment_bytes(index)
}

/// Read one attachment from an existing parser view in normalized metadata order.
pub(crate) fn attachment_bytes_from_parsed(
    parsed: &CapturedMessage<'_>,
    index: usize,
) -> Result<Vec<u8>, MimeError> {
    let part = parsed
        .attachments
        .get(index)
        .and_then(|id| parsed.part(*id))
        .ok_or(MimeError::AttachmentNotFound { index })?;
    Ok(decoded_attachment_bytes(&part, parsed.original_body(&part)))
}

/// Decode one part from its original body range, preserving its pre-charset octets.
pub(crate) fn decoded_attachment_bytes(part: &MessagePart<'_>, encoded_body: &[u8]) -> Vec<u8> {
    match part.encoding() {
        Encoding::Base64 => encodify::base64::MIME.decode(encoded_body).ok(),
        Encoding::QuotedPrintable => encodify::qp::BODY
            .decode(encoded_body)
            .ok()
            .map(Cow::into_owned),
        Encoding::None => None,
    }
    .unwrap_or_else(|| encoded_body.to_vec())
}

/// Describe every attachment using the exact bytes returned by [`attachment_bytes`].
pub(crate) fn attachment_metadata(parsed: &CapturedMessage<'_>) -> Vec<Attachment> {
    parsed
        .attachments
        .iter()
        .filter_map(|id| parsed.part(*id))
        .map(|part| {
            let attachment_bytes = decoded_attachment_bytes(&part, parsed.original_body(&part));
            let content_type = part
                .content_type()
                .filter(|_| !parsed.is_opaque(&part))
                .map(|content_type| match content_type.subtype() {
                    Some(subtype) => format!("{}/{}", content_type.ctype(), subtype),
                    None => content_type.ctype().to_owned(),
                })
                .unwrap_or_else(|| {
                    if parsed.is_opaque(&part) {
                        "application/octet-stream".into()
                    } else if matches!(part.kind(), PartKind::Message(_)) {
                        "message/rfc822".into()
                    } else {
                        "text/plain".into()
                    }
                });
            Attachment {
                filename: part.attachment_name().map(str::to_owned),
                content_type,
                size: attachment_bytes.len() as u64,
                content_hash: lowercase_hexadecimal(&Sha256::digest(&attachment_bytes)),
            }
        })
        .collect()
}

/// Encode bytes as lowercase hexadecimal, two digits per byte.
fn lowercase_hexadecimal(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut encoded = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        encoded.push(char::from(DIGITS[usize::from(byte >> 4)]));
        encoded.push(char::from(DIGITS[usize::from(byte & 0x0f)]));
    }
    encoded
}
