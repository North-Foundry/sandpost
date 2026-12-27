//! One entry of a log and its text: a header line, then indented details.

use chrono::{DateTime, FixedOffset, Local, SecondsFormat};
use std::{backtrace::Backtrace, fmt::Write};
use tracing::Level;

/// What starts every line of an entry after its first one.
pub(crate) const DETAIL_INDENTATION: &str = "    ";

/// Longest single value or message; the rest is replaced by an ellipsis.
const MAXIMUM_VALUE_BYTES: usize = 8 * 1024;

/// Most frames of a stack trace that are written.
const MAXIMUM_FRAMES: usize = 96;

/// Functions at the top of a stack that only collected it.
const COLLECTING_FUNCTIONS: [&str; 9] = [
    "sandpost_logging::",
    "tracing::",
    "tracing_core::",
    "tracing_subscriber::",
    "std::backtrace",
    "std::panicking",
    "core::panicking",
    "core::ops::function",
    "__rust",
];

/// One entry on its way to the disk. Its stack trace is resolved only by the thread that writes it,
/// because naming the functions is slow.
pub(crate) struct Record {
    pub(crate) instant: DateTime<FixedOffset>,
    level: Level,
    target: String,
    message: String,
    fields: String,
    details: Vec<String>,
    backtrace: Option<Backtrace>,
}

impl Record {
    /**
     * Start an entry now, in local time.
     */
    pub(crate) fn new(level: Level, target: &str, message: &str) -> Self {
        let mut record = Self {
            instant: Local::now().fixed_offset(),
            level,
            target: target.to_owned(),
            message: String::new(),
            fields: String::new(),
            details: Vec::new(),
            backtrace: None,
        };
        record.set_message(message);
        record
    }

    /**
     * Set the message; lines after the first become details.
     */
    pub(crate) fn set_message(&mut self, message: &str) {
        let message = printable(message);
        let mut lines = message.lines();
        self.message = lines.next().unwrap_or_default().to_owned();
        self.details.extend(lines.map(str::to_owned));
    }

    /**
     * Tell whether the message is already known.
     */
    pub(crate) fn has_message(&self) -> bool {
        !self.message.is_empty()
    }

    /**
     * Add one named value to the header, or to the details when it has several lines.
     */
    pub(crate) fn add_field(&mut self, name: &str, value: &str) {
        let value = printable(value);
        if value.contains('\n') {
            self.details.push(format!("{name}:"));
            self.details
                .extend(value.lines().map(|line| format!("  {line}")));
        } else {
            append_field(&mut self.fields, name, &value);
        }
    }

    /**
     * Add values already written as `name=value`, such as those of the enclosing spans.
     */
    pub(crate) fn add_written_fields(&mut self, fields: &str) {
        if !fields.is_empty() {
            self.fields.push(' ');
            self.fields.push_str(fields.trim_start());
        }
    }

    /**
     * Add one line of detail.
     */
    pub(crate) fn add_detail(&mut self, detail: &str) {
        self.details
            .extend(printable(detail).lines().map(str::to_owned));
    }

    /**
     * Attach the stack trace of the current thread.
     */
    pub(crate) fn capture_backtrace(&mut self) {
        self.backtrace = Some(Backtrace::force_capture());
    }

    /**
     * Write the entry as it appears in the file.
     */
    pub(crate) fn render(&self) -> String {
        let mut text = format!(
            "{} {} [{}] {}{}\n",
            self.instant.to_rfc3339_opts(SecondsFormat::Millis, false),
            self.level,
            self.target,
            self.message,
            self.fields
        );
        for detail in &self.details {
            let _ = writeln!(text, "{DETAIL_INDENTATION}{detail}");
        }
        if let Some(backtrace) = &self.backtrace {
            let _ = writeln!(text, "{DETAIL_INDENTATION}stack:");
            for line in relevant_frames(&backtrace.to_string()) {
                let _ = writeln!(text, "{DETAIL_INDENTATION}  {line}");
            }
        }
        text
    }
}

/**
 * Append ` name=value`, quoting a value that would not read as one word.
 */
pub(crate) fn append_field(fields: &mut String, name: &str, value: &str) {
    let quoted = value.is_empty()
        || (value.contains(|character: char| character.is_whitespace()) && !value.starts_with('"'));
    let _ = if quoted {
        write!(fields, " {name}={value:?}")
    } else {
        write!(fields, " {name}={value}")
    };
}

/**
 * Limit a value's length and escape the control characters that could disguise a line or drive a
 * terminal. Line breaks stay: callers indent what follows them.
 */
pub(crate) fn printable(value: &str) -> String {
    let mut end = value.len().min(MAXIMUM_VALUE_BYTES);
    while !value.is_char_boundary(end) {
        end -= 1;
    }
    let mut text = String::with_capacity(end);
    for character in value[..end].chars() {
        match character {
            '\n' => text.push('\n'),
            '\t' => text.push(' '),
            '\r' => {}
            character if character.is_control() => text.extend(character.escape_unicode()),
            character => text.push(character),
        }
    }
    if end < value.len() {
        text.push('…');
    }
    without_url_details(text)
}

/**
 * Keep only the scheme and host of web addresses: the rest often holds tokens, and the part before
 * the host may hold a password.
 */
fn without_url_details(text: String) -> String {
    if !text.contains("://") {
        return text;
    }
    let mut kept = String::with_capacity(text.len());
    let mut rest = text.as_str();
    while let Some(position) = rest.find("://") {
        let (before, after) = rest.split_at(position + 3);
        kept.push_str(before);
        rest = after;
        let scheme = before[..position].to_ascii_lowercase();
        if !["http", "https", "ws", "wss"]
            .iter()
            .any(|name| scheme.ends_with(name))
        {
            continue;
        }
        let ends_address = |character: char| {
            character.is_whitespace() || matches!(character, '"' | '\'' | '<' | '>' | '`')
        };
        let (address, following) = after.split_at(after.find(ends_address).unwrap_or(after.len()));
        let authority_end = address.find(['/', '?', '#']).unwrap_or(address.len());
        let (authority, details) = address.split_at(authority_end);
        kept.push_str(authority.rsplit('@').next().unwrap_or_default());
        if details.len() > 1 {
            kept.push_str("/…");
        }
        rest = following;
    }
    kept.push_str(rest);
    kept
}

/**
 * Leave out the frames that only collected the stack, and those beyond the limit.
 */
fn relevant_frames(backtrace: &str) -> Vec<String> {
    let mut frames: Vec<Vec<&str>> = Vec::new();
    for line in backtrace.lines() {
        let line = line.trim();
        match frames.last_mut() {
            Some(frame) if line.starts_with("at ") => frame.push(line),
            _ => frames.push(vec![line]),
        }
    }
    let is_collecting = |frame: &Vec<&str>| {
        let function = frame[0].split_once(": ").map_or(frame[0], |(_, name)| name);
        let function = function.trim_start_matches(['<', '&']);
        COLLECTING_FUNCTIONS
            .iter()
            .any(|prefix| function.starts_with(prefix))
    };
    // A binary without symbols may match nothing or everything: then the whole stack is kept.
    let first = frames
        .iter()
        .position(|frame| !is_collecting(frame))
        .unwrap_or(0);
    let omitted = frames.len().saturating_sub(first + MAXIMUM_FRAMES);
    let mut lines: Vec<String> = frames
        .iter()
        .skip(first)
        .take(MAXIMUM_FRAMES)
        .map(|frame| frame.join("  "))
        .collect();
    if omitted > 0 {
        lines.push(format!("… {omitted} more frames"));
    }
    lines
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * Text from outside cannot start a line that looks like another entry.
     */
    #[test]
    fn foreign_text_cannot_forge_an_entry() {
        let mut record = Record::new(Level::INFO, "test", "first\n2026-01-01 ERROR forged");
        record.add_field("name", "two\nlines");
        record.add_field("spaced", "a b");
        record.add_field("bell", "\u{7}");
        let text = record.render();
        let mut lines = text.lines();
        let header = lines.next().unwrap();
        assert!(header.contains(" INFO [test] first"), "{header}");
        assert!(header.contains("spaced=\"a b\""), "{header}");
        assert!(header.contains("bell=\\u{7}"), "{header}");
        assert!(lines.all(|line| line.starts_with(DETAIL_INDENTATION)));
    }

    /**
     * A very long value is cut at a character.
     */
    #[test]
    fn long_values_are_cut() {
        let text = printable(&"è".repeat(MAXIMUM_VALUE_BYTES));
        assert!(text.ends_with('…') && text.len() <= MAXIMUM_VALUE_BYTES + 3);
    }

    /**
     * Of a web address only the host is written, wherever it appears.
     */
    #[test]
    fn web_addresses_lose_their_details() {
        assert_eq!(
            printable("get https://user:pass@a.test/reset?token=1, then \"http://b.test:80/\""),
            "get https://a.test/… then \"http://b.test:80\""
        );
        assert_eq!(printable("sqlite://data/mail.db"), "sqlite://data/mail.db");
    }

    /**
     * The first frame written is the code that logged, not the logger.
     */
    #[test]
    fn stack_starts_at_the_caller() {
        let frames = relevant_frames(
            "   0: std::backtrace::Backtrace::create\n   1: sandpost_logging::record::capture\n             at a.rs:1\n   2: sandpost_smtp::serve\n             at b.rs:2:3",
        );
        assert_eq!(frames, ["2: sandpost_smtp::serve  at b.rs:2:3"]);
    }
}
