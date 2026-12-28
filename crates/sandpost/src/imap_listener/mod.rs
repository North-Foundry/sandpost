//! Bind and serve the single IMAP service for every user's IMAP accounts.
//!
//! The listener is configured from TOML and environment overrides at startup. Its TLS policy follows the
//! configuration: implicit TLS or STARTTLS with a certificate, required STARTTLS on network
//! addresses, and clear text without a certificate, with a warning on network addresses. The
//! certificate is loaded by [`prepare`] before storage opens, and a certificate failure stops
//! startup. Whether a bind failure does too is the host's choice; see [`crate::listener_binding`].
use crate::configuration::{ImapConfiguration, ImapEncryptionMode, ImapEncryptionSetting};
use crate::imap_backend::ImapAccounts;
use crate::lifecycle::RuntimeError;
use crate::listener_binding::bind_tcp;
use crate::network::{connection_address, connection_host};
use sandpost_application::{Application, ImapSecurity, ImapServerDetails};
use sandpost_imap::{ImapServer, Limits, TlsConfiguration, TransportSecurity};
use std::net::SocketAddr;
use tokio::net::TcpListener;

/// The enabled IMAP listener's address and loaded transport security, ready to bind.
pub(crate) struct PreparedImap {
    pub address: SocketAddr,
    transport_security: TransportSecurity,
    security: ImapSecurity,
}

/// Decide transport security for the configured address.
fn transport_security(
    configuration: &ImapConfiguration,
    address: SocketAddr,
) -> Result<(TransportSecurity, ImapSecurity), RuntimeError> {
    let certificate = match (&configuration.certificate, configuration.encryption) {
        (_, ImapEncryptionSetting::Disabled) | (None, _) => None,
        (Some(paths), _) => Some(
            TlsConfiguration::from_pem_files(&paths.certificate_chain, &paths.private_key)
                .map_err(|error| format!("IMAP TLS certificate: {error}"))?,
        ),
    };
    let Some(configuration_tls) = certificate else {
        return Ok((TransportSecurity::Plaintext, ImapSecurity::None));
    };
    Ok(match configuration.encryption_mode {
        ImapEncryptionMode::Implicit => (
            TransportSecurity::Implicit {
                configuration: configuration_tls,
            },
            ImapSecurity::Implicit,
        ),
        ImapEncryptionMode::StartTls => {
            let required = configuration.encryption == ImapEncryptionSetting::Required
                || !address.ip().to_canonical().is_loopback();
            (
                TransportSecurity::StartTls {
                    configuration: configuration_tls,
                    required,
                },
                if required {
                    ImapSecurity::StartTlsRequired
                } else {
                    ImapSecurity::StartTlsOptional
                },
            )
        }
    })
}

/// Load the enabled listener's certificate before storage opens, so a bad path fails startup
/// without initializing data; `None` when IMAP is disabled.
pub(crate) fn prepare(
    configuration: &ImapConfiguration,
) -> Result<Option<PreparedImap>, RuntimeError> {
    let Some(address) = configuration.listen_address else {
        return Ok(None);
    };
    let (transport_security, security) = transport_security(configuration, address)?;
    Ok(Some(PreparedImap {
        address,
        transport_security,
        security,
    }))
}

impl PreparedImap {
    /// Bind the configured address and publish how clients reach it.
    ///
    /// While the address is unavailable the published details still carry the configured host and
    /// port, which clients use once the service runs, but no bound address.
    pub(crate) async fn listen(
        &self,
        configuration: &ImapConfiguration,
        application: &Application,
    ) -> std::io::Result<(TcpListener, ImapServerDetails)> {
        let bound = async {
            let listener = bind_tcp("IMAP", self.address).await?;
            let address = listener.local_addr()?;
            Ok((listener, address))
        }
        .await;
        let (result, details) = match bound {
            Ok((listener, address)) => {
                let details = self.details(configuration, address, Some(address));
                tracing::info!(listen = %address, security = ?self.security, "IMAP listener bound");
                if self.security == ImapSecurity::None && !address.ip().to_canonical().is_loopback()
                {
                    tracing::warn!(address = %address, "IMAP passwords and mail travel unencrypted on a non-loopback address; set SANDPOST_IMAP_TLS_CERTIFICATE and SANDPOST_IMAP_TLS_PRIVATE_KEY");
                }
                (Ok((listener, details.clone())), details)
            }
            Err(error) => (Err(error), self.details(configuration, self.address, None)),
        };
        application.set_imap_server(Some(details));
        result
    }

    /// Describe the service for clients connecting to an address.
    pub(crate) fn details(
        &self,
        configuration: &ImapConfiguration,
        address: SocketAddr,
        listen_address: Option<SocketAddr>,
    ) -> ImapServerDetails {
        ImapServerDetails {
            enabled: true,
            host: Some(
                configuration
                    .advertised_host
                    .clone()
                    .unwrap_or_else(|| connection_host(connection_address(address))),
            ),
            port: Some(address.port()),
            security: self.security,
            listen_address,
        }
    }

    /// Build the IMAP service that a bound listener serves.
    pub(crate) fn server(
        &self,
        configuration: &ImapConfiguration,
        application: &Application,
    ) -> ImapServer<ImapAccounts> {
        ImapServer::new(ImapAccounts {
            service: application.imap_service(),
        })
        .transport_security(self.transport_security.clone())
        .limits(Limits {
            maximum_connection_count: configuration.maximum_connection_count,
            ..Limits::default()
        })
        .greeting("Sandpost IMAP")
    }
}

#[cfg(test)]
mod tests;
