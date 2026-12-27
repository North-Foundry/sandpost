//! The rules, one for each kind of data. To hide another kind, write a rule and add it to [`RULES`].

use super::{Aliases, RedactionRule};
use regex::Regex;
use std::{net::IpAddr, sync::LazyLock};

/// Every rule, in the order they run: wider ones come first, so that an address is hidden whole
/// before its host could be.
pub(super) const RULES: [&dyn RedactionRule; 8] = [
    &CredentialHeaders,
    &Secrets,
    &WebAddresses,
    &EmailAddresses,
    &HomeDirectories,
    &UserNames,
    &IpAddresses,
    &HostNames,
];

/// What stands in place of every secret.
const SECRET: &str = "secret";

/// Endings that make a dotted name a file rather than a host.
const FILE_EXTENSIONS: [&str; 34] = [
    "app", "asar", "bin", "cjs", "conf", "css", "db", "dll", "dmp", "dylib", "eml", "exe", "html",
    "js", "json", "key", "lock", "log", "map", "mjs", "mts", "node", "partial", "pem", "plist",
    "rs", "so", "sock", "sqlite", "toml", "ts", "txt", "vue", "zip",
];

/**
 * Compile a pattern of this file, which is known to be valid.
 */
fn compile(pattern: &str) -> Regex {
    Regex::new(pattern).expect("redaction patterns are valid")
}

/// Headers that carry credentials: cookies and authorizations.
struct CredentialHeaders;

impl RedactionRule for CredentialHeaders {
    /**
     * Name what stands in place of a secret.
     */
    fn name(&self) -> &'static str {
        SECRET
    }

    /**
     * Match such a header to the end of its line.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(r"(?i)\b(?:(?:set-)?cookie|(?:proxy-)?authorization):\s*(?P<value>[^\r\n]+)")
        });
        &PATTERN
    }

    /**
     * Give secrets no number: nobody needs to tell them apart.
     */
    fn replacement(&self, _value: &str, _aliases: &mut Aliases) -> Option<String> {
        Some(format!("<{SECRET}>"))
    }
}

/// Values named as passwords, tokens and keys. They are never logged on purpose.
struct Secrets;

impl RedactionRule for Secrets {
    /**
     * Name what stands in place of a secret.
     */
    fn name(&self) -> &'static str {
        SECRET
    }

    /**
     * Match the value, quoted or not, after a telling name and `=` or `:`, or after `Bearer`.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(
                r#"(?ix)
                (?: \bbearer\s+
                  | \b[\w-]*(?:password|passwd|secret|token|api[_-]?key|private[_-]?key)["']?\s*[=:]\s*(?:some\()?
                )
                (?P<value> "[^"\r\n]*" | '[^'\r\n]*' | [^\s"',;<>()\[\]{}]+ )"#,
            )
        });
        &PATTERN
    }

    /**
     * Give secrets no number: nobody needs to tell them apart.
     */
    fn replacement(&self, _value: &str, _aliases: &mut Aliases) -> Option<String> {
        Some(format!("<{SECRET}>"))
    }
}

/// Web addresses, of which only the scheme and a name for the host remain.
struct WebAddresses;

impl RedactionRule for WebAddresses {
    /**
     * Name an address after its host, as the rule for hosts does.
     */
    fn name(&self) -> &'static str {
        "host"
    }

    /**
     * Match what follows the scheme.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> =
            LazyLock::new(|| compile(r#"(?i)\b(?:https?|wss?)://(?P<value>[^\s"'<>`)]+)"#));
        &PATTERN
    }

    /**
     * Keep addresses of this computer, which say nothing about anyone.
     */
    fn replacement(&self, value: &str, aliases: &mut Aliases) -> Option<String> {
        let authority = value.split(['/', '?', '#']).next().unwrap_or_default();
        let host = authority.rsplit('@').next().unwrap_or_default();
        let name = match host.strip_prefix('[') {
            Some(rest) => rest.split(']').next().unwrap_or_default(),
            None => host.split(':').next().unwrap_or_default(),
        };
        if name.eq_ignore_ascii_case("localhost") || name.parse().is_ok_and(is_this_computer) {
            return (authority != host).then(|| host.to_owned());
        }
        Some(aliases.name(self.name(), name))
    }
}

/// Email addresses.
struct EmailAddresses;

impl RedactionRule for EmailAddresses {
    /**
     * Name what stands in place of an address.
     */
    fn name(&self) -> &'static str {
        "email"
    }

    /**
     * Match a mailbox in any domain, `localhost` included.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(
                r"(?P<value>[\p{L}\p{N}._%+'/=-]*[\p{L}\p{N}_%+-]@[\p{L}\p{N}](?:[\p{L}\p{N}.-]*[\p{L}\p{N}])?)",
            )
        });
        &PATTERN
    }
}

/// The user's folder in a path, which names a person on most computers.
struct HomeDirectories;

impl RedactionRule for HomeDirectories {
    /**
     * Name the kind of data.
     */
    fn name(&self) -> &'static str {
        "home"
    }

    /**
     * Match the folder on macOS, Linux and Windows, with single or escaped backslashes.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(
                r#"(?i)(?P<value>/(?:Users|home)/[^/\s"':()]+|[a-z]:(?:\\+|/)Users(?:\\+|/)[^\\/"'\r\n]+)"#,
            )
        });
        &PATTERN
    }

    /**
     * Write it as shells do.
     */
    fn replacement(&self, _value: &str, _aliases: &mut Aliases) -> Option<String> {
        Some("~".into())
    }
}

/// Names of users and accounts, where a value says it is one.
struct UserNames;

impl RedactionRule for UserNames {
    /**
     * Name what stands in place of a user.
     */
    fn name(&self) -> &'static str {
        "user"
    }

    /**
     * Match the value of a field that holds a name.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(r#"(?i)\b(?:username|user|login|account)=(?P<value>"[^"\r\n]*"|[^\s<]\S*)"#)
        });
        &PATTERN
    }

    /**
     * Keep identifiers, which mean nothing outside this installation.
     */
    fn replacement(&self, value: &str, aliases: &mut Aliases) -> Option<String> {
        let is_identifier = value.len() == 36
            && value
                .chars()
                .all(|character| character.is_ascii_hexdigit() || character == '-');
        (!is_identifier).then(|| aliases.name(self.name(), value.trim_matches('"')))
    }
}

/// Network addresses of other computers.
struct IpAddresses;

impl RedactionRule for IpAddresses {
    /**
     * Name what stands in place of an address.
     */
    fn name(&self) -> &'static str {
        "ip"
    }

    /**
     * Match what looks like an address; [`Self::replacement`] checks that it is one.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(
                r"(?i)\b(?P<value>(?:\d{1,3}\.){3}\d{1,3}|[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}(?:(?:\d{1,3}\.){3}\d{1,3})?)",
            )
        });
        &PATTERN
    }

    /**
     * Keep addresses of this computer, times and names of Rust modules.
     */
    fn replacement(&self, value: &str, aliases: &mut Aliases) -> Option<String> {
        let address: IpAddr = value.parse().ok()?;
        (!is_this_computer(address)).then(|| aliases.name(self.name(), value))
    }
}

/// Names of other computers.
struct HostNames;

impl RedactionRule for HostNames {
    /**
     * Name what stands in place of a host.
     */
    fn name(&self) -> &'static str {
        "host"
    }

    /**
     * Match a dotted name that is not part of a path.
     */
    fn pattern(&self) -> &Regex {
        static PATTERN: LazyLock<Regex> = LazyLock::new(|| {
            compile(
                r"(?i)(?:^|[^\w./\\<-])(?P<value>(?:[\p{L}\p{N}_](?:[\p{L}\p{N}_-]*[\p{L}\p{N}])?\.)+(?:xn--[a-z0-9-]+|\p{L}{2,}))\b",
            )
        });
        &PATTERN
    }

    /**
     * Skip the frames of a stack trace, where dotted names are functions.
     */
    fn applies_to(&self, line: &str) -> bool {
        let line = line.trim_start();
        !line.starts_with("at ")
            && !line
                .split_once(": ")
                .is_some_and(|(number, _)| number.bytes().all(|byte| byte.is_ascii_digit()))
    }

    /**
     * Keep names of files.
     */
    fn replacement(&self, value: &str, aliases: &mut Aliases) -> Option<String> {
        let ending = value.rsplit('.').next()?.to_ascii_lowercase();
        (!FILE_EXTENSIONS.contains(&ending.as_str())).then(|| aliases.name(self.name(), value))
    }
}

/**
 * Report whether an address names this computer or no computer in particular.
 */
fn is_this_computer(address: IpAddr) -> bool {
    let address = match address {
        IpAddr::V6(address) => address
            .to_ipv4_mapped()
            .map_or(IpAddr::V6(address), IpAddr::V4),
        address => address,
    };
    address.is_loopback() || address.is_unspecified()
}
