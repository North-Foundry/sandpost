//! Hides personal and secret data from a log before it is shared.
//!
//! Each kind of data is a [`RedactionRule`] of its own in [`rules::RULES`]. The same value always gets
//! the same name, such as `<user-1>`, in all the files of a report, so that the log still makes sense.

mod rules;

use regex::{Captures, Regex};
use rules::RULES;
use std::collections::HashMap;

/// What a pattern calls the part of its match that is replaced.
const VALUE: &str = "value";

/// Hides one kind of data. A rule says what to look for in the group `value` of its pattern; the
/// default behaviour names what it finds after the rule.
trait RedactionRule: Sync {
    /**
     * Name the kind of data, as shown in its place.
     */
    fn name(&self) -> &'static str;

    /**
     * Return the pattern, compiled once. The text to hide is its group `value`.
     */
    fn pattern(&self) -> &Regex;

    /**
     * Report whether a line can contain this kind of data.
     */
    fn applies_to(&self, _line: &str) -> bool {
        true
    }

    /**
     * Choose what stands in place of a value; nothing leaves it visible.
     */
    fn replacement(&self, value: &str, aliases: &mut Aliases) -> Option<String> {
        Some(aliases.name(self.name(), value))
    }

    /**
     * Hide this kind of data in a line, keeping what is around it.
     */
    fn apply(&self, line: &str, aliases: &mut Aliases) -> String {
        self.pattern()
            .replace_all(line, |found: &Captures| {
                let whole = found.get_match();
                let Some(value) = found.name(VALUE) else {
                    return whole.as_str().to_owned();
                };
                let Some(replacement) = self.replacement(value.as_str(), aliases) else {
                    return whole.as_str().to_owned();
                };
                format!(
                    "{}{replacement}{}",
                    &line[whole.start()..value.start()],
                    &line[value.end()..whole.end()]
                )
            })
            .into_owned()
    }
}

/// Stable names given to hidden values.
#[derive(Default)]
struct Aliases {
    names: HashMap<(&'static str, String), usize>,
    counts: HashMap<&'static str, usize>,
}

impl Aliases {
    /**
     * Name a value: the first of its kind is 1. Case does not make it another value.
     */
    fn name(&mut self, kind: &'static str, value: &str) -> String {
        let counts = &mut self.counts;
        let number = *self
            .names
            .entry((kind, value.to_lowercase()))
            .or_insert_with(|| {
                let count = counts.entry(kind).or_default();
                *count += 1;
                *count
            });
        format!("<{kind}-{number}>")
    }
}

/// Hides data with every rule, in order. Use one for all the files of a report.
#[derive(Default)]
pub struct Redactor {
    aliases: Aliases,
}

impl Redactor {
    /**
     * Hide personal and secret data in a text, line by line.
     */
    pub fn redact(&mut self, text: &str) -> String {
        let mut redacted = String::with_capacity(text.len());
        for line in text.split_inclusive('\n') {
            let mut line = line.to_owned();
            for rule in RULES {
                if rule.applies_to(&line) {
                    line = rule.apply(&line, &mut self.aliases);
                }
            }
            redacted.push_str(&line);
        }
        redacted
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /**
     * Hide data in one text with fresh names.
     */
    fn redact(text: &str) -> String {
        Redactor::default().redact(text)
    }

    /**
     * Each kind of data is replaced, and what surrounds it stays.
     */
    #[test]
    fn every_kind_of_data_is_hidden() {
        for (text, expected) in [
            (
                "login password=hunter2 done",
                "login password=<secret> done",
            ),
            (r#"{"api_key": "abc def"}"#, r#"{"api_key": <secret>}"#),
            ("Authorization: Bearer abc.def-1", "Authorization: <secret>"),
            ("sent Bearer abc.def-1 twice", "sent Bearer <secret> twice"),
            (r#"token=Some("a b")"#, "token=Some(<secret>)"),
            ("cookie: session=abc; other=def", "cookie: <secret>"),
            (
                "GET https://shop.example.com/… failed",
                "GET https://<host-1> failed",
            ),
            ("wss://user:pass@example.com:8443/a?b=c", "wss://<host-1>"),
            ("from Ann.Lee+x@example.test, ok", "from <email-1>, ok"),
            ("data=/Users/ann/Library/x", "data=~/Library/x"),
            ("at /home/ann/app", "at ~/app"),
            (r"C:\Users\Ann Lee\AppData\x", r"~\AppData\x"),
            (r#"path="C:\\Users\\Ann\\x""#, r#"path="~\\x""#),
            ("username=ann.lee mode=web", "username=<user-1> mode=web"),
            (r#"username="ann lee" x=1"#, "username=<user-1> x=1"),
            ("peer=Some(192.168.1.20)", "peer=Some(<ip-1>)"),
            ("peer=[2001:db8::7]:25", "peer=[<ip-1>]:25"),
            ("host=mail.example.org:587", "host=<host-1>:587"),
            (
                "lookup of smtp.example.it failed",
                "lookup of <host-1> failed",
            ),
        ] {
            assert_eq!(redact(text), expected, "{text}");
        }
    }

    /**
     * What helps to understand a problem and tells nothing about people stays as it is.
     */
    #[test]
    fn technical_details_stay_readable() {
        for text in [
            "2026-12-27T14:32:08.412+01:00 INFO [sandpost::lifecycle] runtime ready http=127.0.0.1:1080 smtp=[::1]:1025",
            "listening on 0.0.0.0:25 and http://localhost:1420/",
            "version=0.6.0-beta.1 electron=45.8.2 chromium=150.0.7871.46 file=sandpost.sqlite3-wal",
            "cannot read desktop.json or main.js",
            "    0: sandpost_smtp::session::run  at crates/sandpost-smtp/src/session/mod.rs:12:3",
            "    at Socket.emit (node:events:514:28)",
            "    at Frames.receive (file:///Applications/Sandpost.app/Contents/main.js:3557:35)",
            "message=af91c1a4-81ef-4e99-9c66-5db1a55d88ee user=af91c1a4-81ef-4e99-9c66-5db1a55d88ee",
            "invalid token at line 3; the password is wrong",
        ] {
            assert_eq!(redact(text), text);
        }
    }

    /**
     * One value has one name in every file, whatever its case, and different values differ.
     */
    #[test]
    fn names_are_stable_across_files() {
        let mut redactor = Redactor::default();
        assert_eq!(
            redactor.redact("a@example.test b@example.test\nA@Example.test"),
            "<email-1> <email-2>\n<email-1>"
        );
        assert_eq!(redactor.redact("b@example.test"), "<email-2>");
        assert_eq!(
            redactor.redact("https://a.example/x host=A.example"),
            "https://<host-1> host=<host-1>"
        );
    }

    /**
     * Hiding what is already hidden changes nothing, so rules never touch each other's names.
     */
    #[test]
    fn redaction_can_be_repeated() {
        let once =
            redact("password=x a@b.test https://c.test/d 10.0.0.1 username=e /Users/f/g h.test");
        assert_eq!(redact(&once), once);
    }
}
