//! Public browser origin of an instance published through a TLS-terminating reverse proxy.

use axum::http::{Uri, uri::Scheme};

/// The origin browsers use to reach the instance, as configured by its operator.
///
/// It replaces trust in `X-Forwarded-*` headers, which any client can send.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PublicOrigin {
    serialized: String,
    secure: bool,
}

/// A public URL that is not a plain HTTP or HTTPS origin.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct InvalidPublicOrigin;

impl PublicOrigin {
    /// Accept an HTTP or HTTPS origin without credentials, path, query, or fragment, and
    /// normalize it to the form browsers send: lowercase, without a default port.
    pub fn parse(value: &str) -> Result<Self, InvalidPublicOrigin> {
        if value.contains(['#', '@']) {
            return Err(InvalidPublicOrigin);
        }
        let uri: Uri = value.parse().map_err(|_| InvalidPublicOrigin)?;
        let secure = match uri.scheme() {
            Some(scheme) if *scheme == Scheme::HTTPS => true,
            Some(scheme) if *scheme == Scheme::HTTP => false,
            _ => return Err(InvalidPublicOrigin),
        };
        let authority = uri.authority().ok_or(InvalidPublicOrigin)?;
        if authority.host().is_empty()
            || !matches!(
                uri.path_and_query().map(|path| path.as_str()),
                None | Some("/")
            )
        {
            return Err(InvalidPublicOrigin);
        }
        let port = match authority.as_str().strip_prefix(authority.host()) {
            Some("") => None,
            Some(suffix) => Some(
                suffix
                    .strip_prefix(':')
                    .and_then(|digits| digits.parse::<u16>().ok())
                    .filter(|port| *port != 0)
                    .ok_or(InvalidPublicOrigin)?,
            ),
            None => return Err(InvalidPublicOrigin),
        };
        let (scheme, default_port) = if secure { ("https", 443) } else { ("http", 80) };
        let host = authority.host().to_ascii_lowercase();
        Ok(Self {
            serialized: match port.filter(|port| *port != default_port) {
                Some(port) => format!("{scheme}://{host}:{port}"),
                None => format!("{scheme}://{host}"),
            },
            secure,
        })
    }

    /// Return the origin exactly as browsers send it in the `Origin` header.
    pub fn as_str(&self) -> &str {
        &self.serialized
    }

    /// Return the host and any non-default port, as browsers send them in the `Host` header.
    pub(crate) fn authority(&self) -> &str {
        self.serialized
            .split_once("://")
            .map_or(self.serialized.as_str(), |(_, authority)| authority)
    }

    /// Report whether browsers reach the instance through HTTPS.
    pub fn is_secure(&self) -> bool {
        self.secure
    }
}
