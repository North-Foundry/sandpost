//! Render a plain-text startup summary from resolved settings and bound listeners.

use crate::configuration::Configuration;
use crate::network::{connection_address, connection_host};
use sandpost_application::{
    ImapSecurity, ImapServerDetails, ListenerProblem, ListenerService, MailListenerEncryption,
};
use std::{
    fmt::{self, Display, Formatter},
    net::SocketAddr,
};

/// Operator-facing state after storage initialization and listener binds.
pub struct StartupSummary<'configuration> {
    pub configuration: &'configuration Configuration,
    /// The global SMTP server's actual bound address.
    pub mail_listen_address: SocketAddr,
    /// Whether SMTP sessions must authenticate with an SMTP access.
    pub mail_authentication_required: bool,
    /// How SMTP sessions are protected in transit.
    pub mail_encryption: MailListenerEncryption,
    pub web_listen_address: SocketAddr,
    /// The IMAP service's connection details, or `None` when IMAP is disabled.
    pub imap: Option<&'configuration ImapServerDetails>,
    pub bootstrap_secret: Option<&'configuration str>,
    /// Services still waiting for their address.
    pub listener_problems: &'configuration [ListenerProblem],
}

impl StartupSummary<'_> {
    /// Tell what a service's `Listening` row shows: its bound address, or why it has none.
    fn listening(&self, service: ListenerService, address: SocketAddr) -> String {
        match self.problem(service) {
            Some(problem) => format!("no, waiting for the address ({})", problem.error),
            None => address.to_string(),
        }
    }

    /// Find why a service is not running.
    fn problem(&self, service: ListenerService) -> Option<&ListenerProblem> {
        self.listener_problems
            .iter()
            .find(|problem| problem.service == service)
    }
}

impl Display for StartupSummary<'_> {
    /// Render only connection and storage information, independently of tracing filters.
    fn fmt(&self, formatter: &mut Formatter<'_>) -> fmt::Result {
        let web_connection_address = connection_address(self.web_listen_address);
        // SocketAddr brackets IPv6; escape a scoped address's zone delimiter in URLs.
        let web_url = format!("http://{web_connection_address}").replace('%', "%25");

        writeln!(
            formatter,
            "\nSandpost\n  Local email capture for development"
        )?;
        let mail_connection_address = connection_address(self.mail_listen_address);
        let mail_rows = [
            ("Host", connection_host(mail_connection_address)),
            ("Port", mail_connection_address.port().to_string()),
            (
                "Encryption",
                match self.mail_encryption {
                    MailListenerEncryption::None => "none",
                    MailListenerEncryption::StartTlsOptional => "STARTTLS (optional)",
                    MailListenerEncryption::StartTlsRequired => "STARTTLS (required)",
                    MailListenerEncryption::Implicit => "implicit TLS",
                }
                .into(),
            ),
            (
                "Auth",
                if self.mail_authentication_required {
                    "required (SMTP access credentials, PLAIN/LOGIN)".into()
                } else {
                    "optional (unauthenticated local mail accepted)".into()
                },
            ),
            (
                "Listening",
                self.listening(ListenerService::Smtp, self.mail_listen_address),
            ),
        ];
        write_section(formatter, "SMTP", &mail_rows)?;
        let imap_rows = match self.imap {
            Some(imap) => {
                let mut rows = Vec::new();
                if let Some(host) = &imap.host {
                    rows.push(("Host", host.clone()));
                }
                if let Some(port) = imap.port {
                    rows.push(("Port", port.to_string()));
                }
                rows.push((
                    "Security",
                    match imap.security {
                        ImapSecurity::None => "none (passwords in clear text)",
                        ImapSecurity::StartTlsOptional => "STARTTLS (optional)",
                        ImapSecurity::StartTlsRequired => "STARTTLS (required)",
                        ImapSecurity::Implicit => "implicit TLS (IMAPS)",
                    }
                    .into(),
                ));
                rows.push((
                    "Accounts",
                    "personal IMAP accounts are created in the web interface".into(),
                ));
                if let Some(problem) = self.problem(ListenerService::Imap) {
                    rows.push((
                        "Listening",
                        self.listening(ListenerService::Imap, problem.address),
                    ));
                } else if let Some(address) = imap.listen_address {
                    rows.push(("Listening", address.to_string()));
                }
                rows
            }
            None => vec![("Status", "disabled (SANDPOST_IMAP_ENABLED=false)".into())],
        };
        write_section(formatter, "IMAP", &imap_rows)?;
        let mut web_rows = Vec::new();
        let frontend_available = sandpost_web_api::EMBEDDED_FRONTEND
            || self.configuration.frontend_directory.is_some()
            || self.configuration.frontend_proxy_url.is_some();
        if frontend_available {
            web_rows.push(("Web UI", web_url.clone()));
        }
        if let Some(origin) = &self.configuration.public_origin {
            web_rows.push(("Public URL", origin.as_str().to_owned()));
        }
        if let Some(url) = &self.configuration.frontend_proxy_url {
            web_rows.push(("Frontend proxy", url.clone()));
        }
        // Link to an implemented resource; the API prefix itself has no route.
        web_rows.push(("API", format!("{web_url}/api/v1/messages")));
        web_rows.push((
            "Listening",
            self.listening(ListenerService::Http, self.web_listen_address),
        ));
        write_section(formatter, "HTTP", &web_rows)?;
        write_section(
            formatter,
            "Storage",
            &[
                (
                    "Configuration",
                    match &self.configuration.configuration_path {
                        Some(path) => path.display().to_string(),
                        None => "defaults and environment".into(),
                    },
                ),
                (
                    "Data",
                    self.configuration.data_directory.display().to_string(),
                ),
                (
                    "Database",
                    format!("SQLite · {}", self.configuration.database_path.display()),
                ),
                ("Attachments", "in original messages (SQLite)".into()),
            ],
        )?;
        if let Some(secret) = self.bootstrap_secret {
            writeln!(
                formatter,
                "\nINSTANCE NOT INITIALIZED\n\nComplete the initial setup using the web interface."
            )?;
            writeln!(
                formatter,
                "Local setup URL: {web_url}/setup\n\nBootstrap secret:\n{secret}"
            )?;
        }
        if self.problem(ListenerService::Smtp).is_some() {
            return writeln!(formatter, "\nNot receiving mail yet.\n");
        }
        writeln!(formatter, "\nReady to receive mail.\n")
    }
}

/// Write aligned section rows, escaping controls so configured paths remain plain text.
fn write_section(
    formatter: &mut Formatter<'_>,
    title: &str,
    rows: &[(&str, String)],
) -> fmt::Result {
    let label_width = rows.iter().map(|(label, _)| label.len()).max().unwrap_or(0);
    writeln!(formatter, "\n{title}")?;
    for (label, value) in rows {
        write!(formatter, "  {label:label_width$}  ")?;
        for character in value.chars() {
            if character.is_control() {
                write!(formatter, "{}", character.escape_default())?;
            } else {
                write!(formatter, "{character}")?;
            }
        }
        writeln!(formatter)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests;
