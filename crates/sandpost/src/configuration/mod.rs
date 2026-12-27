//! Load shared file settings and environment overrides with platform data defaults.

use sandpost_application::SpamCheckSettings;
use sandpost_logging::{LogFileSettings, LoggingSettings, RetentionPolicy};
use std::{
    net::{IpAddr, Ipv4Addr, SocketAddr},
    path::PathBuf,
};

mod file;

/// Environment variable naming the configuration file to read.
const CONFIGURATION_PATH_SETTING: &str = "SANDPOST_CONFIG";
/// Shared home configuration file, used when the variable is absent.
const SHARED_CONFIGURATION_FILE: &str = ".sandpost/config.toml";

/// When SMTP sessions must authenticate with an SMTP access before submitting mail.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MailAuthenticationSetting {
    /// Optional on loopback listeners (local development), required on every other address.
    #[serde(rename = "auto")]
    Automatic,
    /// Always required, including on loopback.
    Required,
    /// Never required; unauthenticated mail is accepted on any address. An explicit opt-in.
    Optional,
}

/// When SMTP sessions must be encrypted with TLS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MailEncryptionSetting {
    /// With a certificate: required on non-loopback listeners, offered on loopback. Without a
    /// certificate: no TLS.
    #[serde(rename = "auto")]
    Automatic,
    /// Always required; a certificate must be configured.
    Required,
    /// Never offered, even if a certificate is configured.
    #[serde(rename = "off")]
    Disabled,
}

/// How TLS starts on the SMTP listener.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MailEncryptionMode {
    /// Clients connect in clear text and upgrade with STARTTLS (ports 25 and 587).
    StartTls,
    /// Every connection starts with a TLS handshake (port 465).
    Implicit,
}

/// When IMAP sessions must be encrypted with TLS.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImapEncryptionSetting {
    /// With a certificate: implicit TLS, or STARTTLS required on non-loopback addresses and
    /// offered on loopback. Without a certificate: clear text, allowed only on loopback.
    #[serde(rename = "auto")]
    Automatic,
    /// Always required; a certificate must be configured.
    Required,
    /// Never offered; passwords travel in clear text on any address. An explicit opt-in.
    #[serde(rename = "off")]
    Disabled,
}

/// How TLS starts on the IMAP listener.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ImapEncryptionMode {
    /// Every connection starts with a TLS handshake (IMAPS, conventionally port 993).
    Implicit,
    /// Clients connect in clear text and upgrade with STARTTLS (conventionally port 143).
    StartTls,
}

/// Resolved IMAP service settings from TOML, environment overrides, and defaults.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ImapConfiguration {
    /// Listener address; `None` when `imap.enabled` or `SANDPOST_IMAP_ENABLED` is false.
    pub listen_address: Option<SocketAddr>,
    pub encryption: ImapEncryptionSetting,
    pub encryption_mode: ImapEncryptionMode,
    /// Resolved IMAP TOML/environment certificate pair, else the resolved SMTP pair.
    pub certificate: Option<MailCertificatePaths>,
    /// Host name shown to users, from `imap.host` or `SANDPOST_IMAP_HOST`.
    pub advertised_host: Option<String>,
    /// Most concurrent IMAP sessions, from `imap.max_connections` or its environment override.
    pub maximum_connection_count: usize,
}

/// PEM files holding the SMTP server's certificate chain and private key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MailCertificatePaths {
    pub certificate_chain: PathBuf,
    pub private_key: PathBuf,
}

/// Resolved runtime settings shared by the CLI and embedding hosts; validated before startup.
#[derive(Debug, Clone)]
pub struct Configuration {
    pub web_listen_address: SocketAddr,
    /// Origin browsers use through a reverse proxy, from `http.public_url` or
    /// `SANDPOST_HTTP_PUBLIC_URL`.
    pub public_origin: Option<sandpost_web_api::PublicOrigin>,
    /// Optional frontend origin from the CLI override or `[frontend].proxy_url`.
    pub frontend_proxy_url: Option<String>,
    /// Built frontend an embedding host ships as files, served instead of the embedded one. Only
    /// the host sets it; no file, variable or option does.
    pub frontend_directory: Option<PathBuf>,
    /// Whether mail can be shared with public links. Only an embedding host turns it off, when the
    /// links could not be reached; no file, variable or option does.
    pub message_sharing_enabled: bool,
    /// SMTP listener address from environment, TOML, or the 127.0.0.1:1025 default.
    pub mail_listen_address: SocketAddr,
    /// SMTP AUTH requirement, from `smtp.auth` or `SANDPOST_SMTP_AUTH`.
    pub mail_authentication: MailAuthenticationSetting,
    /// SMTP TLS requirement, from `smtp.tls` or `SANDPOST_SMTP_TLS`.
    pub mail_encryption: MailEncryptionSetting,
    /// How TLS starts, from `smtp.tls_mode` or `SANDPOST_SMTP_TLS_MODE`.
    pub mail_encryption_mode: MailEncryptionMode,
    /// Resolved `smtp.tls_certificate`/`smtp.tls_private_key` pair with independent environment overrides.
    pub mail_certificate: Option<MailCertificatePaths>,
    /// The single IMAP service shared by every user's IMAP accounts.
    pub imap: ImapConfiguration,
    /// Whether `/mcp` is served, from `mcp.enabled` or `SANDPOST_MCP_ENABLED`; on by default.
    pub mcp_enabled: bool,
    pub data_directory: PathBuf,
    pub database_path: PathBuf,
    /// Maximum scope depth, counting roots as zero; defaults to two.
    pub maximum_scope_depth: Option<usize>,
    /// Let link checks contact loopback, private and other non-public addresses; off by default.
    pub link_check_allow_internal_addresses: bool,
    /// Catalog of spam engines used instead of the built-in one, from `spam_check.catalog` or
    /// `SANDPOST_SPAM_CHECK_CATALOG`. It decides which programs Owners can install.
    pub spam_catalog: Option<PathBuf>,
    /// Download the newest published catalog at startup; on by default, from
    /// `spam_check.catalog_updates` or `SANDPOST_SPAM_CHECK_CATALOG_UPDATES`.
    pub spam_catalog_updates: bool,
    /// Folder with the user's spam rules, one folder per engine, from `spam_check.rules_directory`
    /// or `SANDPOST_SPAM_CHECK_RULES_DIRECTORY`; `~/.sandpost` by default.
    pub spam_rules_directory: Option<PathBuf>,
    /// Persona execution limits and network policy from `[personas]` and `SANDPOST_PERSONAS_*`.
    pub personas: PersonaConfiguration,
    /// SMTP Outbound delivery limits, network policy and key file from `[outbound]` and
    /// `SANDPOST_OUTBOUND_*`.
    pub outbound: OutboundConfiguration,
    /// Tracing filter for standard error, from `sandpost.log_level` or `SANDPOST_LOG_LEVEL`.
    pub log_level: String,
    /// Log files from `[logging]` and `SANDPOST_LOG_*`.
    pub logging: LoggingConfiguration,
    /// The configuration file that was read; absent while defaults and environment alone apply.
    pub configuration_path: Option<PathBuf>,
}

/// What is written to the log files, and for how long it stays.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LoggingConfiguration {
    /// Level of the files, or a tracing filter; `off` writes none.
    pub file_level: String,
    /// Days kept, today included; defaults to 14.
    pub retention_days: u32,
    /// Space all log files may take together; defaults to 200.
    pub maximum_megabytes: u64,
}

impl Default for LoggingConfiguration {
    /**
     * Return the documented defaults: what happens, and its details only in development builds.
     */
    fn default() -> Self {
        Self {
            file_level: if cfg!(debug_assertions) {
                "debug"
            } else {
                "info"
            }
            .into(),
            retention_days: 14,
            maximum_megabytes: 200,
        }
    }
}

/// Persona execution limits and outbound network policy.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PersonaConfiguration {
    /// Let Personas request loopback, private and other non-public addresses; off by default.
    pub allow_internal_addresses: bool,
    /// Longest single `wait`; defaults to 600 seconds.
    pub maximum_wait_seconds: u64,
    /// Longest execution including waits and requests; defaults to 1800 seconds.
    pub execution_timeout_seconds: u64,
    /// Executions active at once, including waiting ones; defaults to 64.
    pub concurrent_executions: usize,
    /// Outbound requests in flight at once; defaults to 8.
    pub concurrent_requests: usize,
}

impl Default for PersonaConfiguration {
    /**
     * Return the documented defaults.
     */
    fn default() -> Self {
        Self {
            allow_internal_addresses: false,
            maximum_wait_seconds: 600,
            execution_timeout_seconds: 1800,
            concurrent_executions: 64,
            concurrent_requests: 8,
        }
    }
}

/// SMTP Outbound delivery limits, retry policy, network policy and password key location.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OutboundConfiguration {
    /// Let SMTP Outbounds use loopback, private and other non-public addresses; off by default.
    pub allow_internal_addresses: bool,
    /// Delivery attempts running at once; defaults to 4.
    pub concurrent_deliveries: usize,
    /// Attempts before transiently failing recipients are given up; defaults to 8.
    pub maximum_attempts: u32,
    /// Delay before the second attempt, doubling afterwards up to one hour; defaults to 60.
    pub retry_delay_seconds: u64,
    /// File holding the key that encrypts SMTP Outbound passwords; created when missing.
    pub secret_key_path: PathBuf,
}

impl OutboundConfiguration {
    /**
     * Convert the configuration into application settings with the loaded key.
     */
    pub fn settings(
        &self,
        secret_key: Option<sandpost_application::OutboundSecretKey>,
    ) -> sandpost_application::OutboundSettings {
        sandpost_application::OutboundSettings {
            allow_internal_addresses: self.allow_internal_addresses,
            concurrent_deliveries: self.concurrent_deliveries,
            maximum_attempts: self.maximum_attempts,
            retry_delay: std::time::Duration::from_secs(self.retry_delay_seconds),
            secret_key,
            ..sandpost_application::OutboundSettings::default()
        }
    }
}

impl PersonaConfiguration {
    /**
     * Convert the configuration into application settings, keeping other defaults.
     */
    pub fn settings(&self) -> sandpost_application::PersonaSettings {
        sandpost_application::PersonaSettings {
            allow_internal_addresses: self.allow_internal_addresses,
            maximum_wait: std::time::Duration::from_secs(self.maximum_wait_seconds),
            execution_timeout: std::time::Duration::from_secs(self.execution_timeout_seconds),
            concurrent_executions: self.concurrent_executions,
            concurrent_requests: self.concurrent_requests,
            ..sandpost_application::PersonaSettings::default()
        }
    }
}

/// A configuration file or setting that cannot be used, named for the operator.
#[derive(Debug, thiserror::Error)]
pub enum ConfigurationError {
    #[error("invalid configuration file {}: {reason}", path.display())]
    File { path: PathBuf, reason: String },
    #[error("invalid {setting_name}: {reason}")]
    Invalid {
        setting_name: &'static str,
        reason: String,
    },
}

impl Configuration {
    /// Validate settings after parsing or editing their typed representation.
    pub(crate) fn validate(&self) -> Result<(), ConfigurationError> {
        let invalid = |setting_name, reason: &str| ConfigurationError::Invalid {
            setting_name,
            reason: reason.into(),
        };
        if let Some(url) = &self.frontend_proxy_url {
            let proxy = crate::frontend_proxy::FrontendProxy::from_url(url).map_err(|error| {
                invalid(
                    "frontend.proxy_url / --frontend-proxy-url",
                    &error.to_string(),
                )
            })?;
            proxy
                .validate_listener(self.web_listen_address)
                .map_err(|error| {
                    invalid(
                        "frontend.proxy_url / --frontend-proxy-url",
                        &error.to_string(),
                    )
                })?;
        }
        let smtp_needs_certificate = self.mail_encryption == MailEncryptionSetting::Required
            || (self.mail_encryption != MailEncryptionSetting::Disabled
                && self.mail_encryption_mode == MailEncryptionMode::Implicit);
        if smtp_needs_certificate && self.mail_certificate.is_none() {
            return Err(invalid(
                "SANDPOST_SMTP_TLS",
                "required or implicit TLS needs SANDPOST_SMTP_TLS_CERTIFICATE and SANDPOST_SMTP_TLS_PRIVATE_KEY",
            ));
        }
        if self.imap.encryption == ImapEncryptionSetting::Required
            && self.imap.certificate.is_none()
        {
            return Err(invalid(
                "SANDPOST_IMAP_TLS",
                "required TLS needs SANDPOST_IMAP_TLS_CERTIFICATE and SANDPOST_IMAP_TLS_PRIVATE_KEY (or the SMTP certificate)",
            ));
        }
        if let Some(address) = self.imap.listen_address
            && self.imap.encryption == ImapEncryptionSetting::Automatic
            && self.imap.certificate.is_none()
            && !address.ip().to_canonical().is_loopback()
        {
            return Err(invalid(
                "SANDPOST_IMAP_BIND_ADDRESS",
                "IMAP on a non-loopback address needs a TLS certificate (SANDPOST_IMAP_TLS_CERTIFICATE and SANDPOST_IMAP_TLS_PRIVATE_KEY); set SANDPOST_IMAP_TLS=off to accept passwords in clear text",
            ));
        }
        if !(1..=3650).contains(&self.logging.retention_days) {
            return Err(invalid(
                "SANDPOST_LOG_RETENTION_DAYS",
                "expected a number of days from 1 to 3650",
            ));
        }
        if !(50..=100_000).contains(&self.logging.maximum_megabytes) {
            return Err(invalid(
                "SANDPOST_LOG_MAXIMUM_MEGABYTES",
                "expected a number of megabytes from 50 to 100000",
            ));
        }
        let personas = &self.personas;
        if !(4..=86_400).contains(&personas.execution_timeout_seconds) {
            return Err(invalid(
                "SANDPOST_PERSONAS_EXECUTION_TIMEOUT_SECONDS",
                "expected a number of seconds from 4 to 86400",
            ));
        }
        if personas.maximum_wait_seconds == 0
            || personas.maximum_wait_seconds > personas.execution_timeout_seconds / 4 * 3
        {
            return Err(invalid(
                "SANDPOST_PERSONAS_MAXIMUM_WAIT_SECONDS",
                "expected at least 1 second and at most three quarters of the execution timeout",
            ));
        }
        if !(1..=1024).contains(&personas.concurrent_executions) {
            return Err(invalid(
                "SANDPOST_PERSONAS_CONCURRENT_EXECUTIONS",
                "expected a number from 1 to 1024",
            ));
        }
        if !(1..=256).contains(&personas.concurrent_requests) {
            return Err(invalid(
                "SANDPOST_PERSONAS_CONCURRENT_REQUESTS",
                "expected a number from 1 to 256",
            ));
        }
        let outbound = &self.outbound;
        if !(1..=64).contains(&outbound.concurrent_deliveries) {
            return Err(invalid(
                "SANDPOST_OUTBOUND_CONCURRENT_DELIVERIES",
                "expected a number from 1 to 64",
            ));
        }
        if !(1..=100).contains(&outbound.maximum_attempts) {
            return Err(invalid(
                "SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS",
                "expected a number from 1 to 100",
            ));
        }
        if !(1..=86_400).contains(&outbound.retry_delay_seconds) {
            return Err(invalid(
                "SANDPOST_OUTBOUND_RETRY_DELAY_SECONDS",
                "expected a number of seconds from 1 to 86400",
            ));
        }
        if !(1..=10_000).contains(&self.imap.maximum_connection_count) {
            return Err(invalid(
                "SANDPOST_IMAP_MAX_CONNECTIONS",
                "expected a number from 1 to 10000",
            ));
        }
        if let Some(host) = &self.imap.advertised_host
            && (host.len() > 253
                || host.chars().any(|character| {
                    character.is_whitespace() || character.is_control() || character == '/'
                }))
        {
            return Err(invalid(
                "SANDPOST_IMAP_HOST",
                "expected a host name or address",
            ));
        }
        self.validate_listener_conflicts()
    }

    /// Reject definite conflicts among operator-configured listeners before touching storage.
    /// Port zero requests independent ephemeral ports. Cross-family wildcard overlap depends
    /// on the platform's dual-stack policy and remains subject to the actual bind result.
    fn validate_listener_conflicts(&self) -> Result<(), ConfigurationError> {
        let listeners = [
            ("HTTP", Some(self.web_listen_address)),
            ("SMTP", Some(self.mail_listen_address)),
            ("IMAP", self.imap.listen_address),
        ];
        for (index, (name, address)) in listeners.iter().enumerate() {
            let Some(address) = address else { continue };
            for (other_name, other_address) in &listeners[index + 1..] {
                let Some(other_address) = other_address else {
                    continue;
                };
                let canonical_address = address.ip().to_canonical();
                let other_canonical_address = other_address.ip().to_canonical();
                if address.port() != 0
                    && address.port() == other_address.port()
                    && canonical_address.is_ipv4() == other_canonical_address.is_ipv4()
                    && (canonical_address == other_canonical_address
                        || canonical_address.is_unspecified()
                        || other_canonical_address.is_unspecified())
                {
                    return Err(ConfigurationError::Invalid {
                        setting_name: "listener addresses",
                        reason: format!(
                            "{name} {address} conflicts with {other_name} {other_address}; use different ports or non-overlapping bind addresses"
                        ),
                    });
                }
            }
        }
        Ok(())
    }

    /// Read the configured file, then apply environment overrides and platform defaults.
    ///
    /// `SANDPOST_CONFIG` names an explicit file that must exist; without it the shared home file
    /// is read when present.
    pub fn from_environment() -> Result<Self, ConfigurationError> {
        Self::from_environment_with_frontend_proxy_url(None)
    }

    /// Resolve CLI frontend selection above the TOML value before validating the configuration.
    pub fn from_environment_with_frontend_proxy_url(
        frontend_proxy_url: Option<&str>,
    ) -> Result<Self, ConfigurationError> {
        reject_legacy_listeners(&|name| {
            std::env::var_os(name).map(|value| value.to_string_lossy().into_owned())
        })?;
        let environment_value = |setting_name: &str| std::env::var(setting_name).ok();
        let configuration_file = configuration_file(&environment_value)?;
        Self::from_sources_with_frontend_proxy_url(
            environment_value,
            configuration_file,
            frontend_proxy_url,
        )
    }

    /// Resolve the configuration file from a supplied lookup, which keeps tests off the process environment.
    #[cfg(test)]
    pub(crate) fn from_environment_values(
        environment_value: impl Fn(&str) -> Option<String>,
    ) -> Result<Self, ConfigurationError> {
        let configuration_file = configuration_file(&environment_value)?;
        Self::from_sources(environment_value, configuration_file)
    }

    /// Merge an optional file's settings below environment values without changing the process.
    #[cfg(test)]
    fn from_sources(
        environment_value: impl Fn(&str) -> Option<String>,
        configuration_file: Option<ConfigurationFile>,
    ) -> Result<Self, ConfigurationError> {
        Self::from_sources_with_frontend_proxy_url(environment_value, configuration_file, None)
    }

    /// Merge the frontend CLI override before checking the effective file and environment settings.
    fn from_sources_with_frontend_proxy_url(
        environment_value: impl Fn(&str) -> Option<String>,
        configuration_file: Option<ConfigurationFile>,
        frontend_proxy_url: Option<&str>,
    ) -> Result<Self, ConfigurationError> {
        reject_legacy_listeners(&environment_value)?;
        let file = configuration_file
            .as_ref()
            .map(|configuration_file| {
                file::FileConfiguration::read(&configuration_file.path, configuration_file.required)
            })
            .transpose()?
            .flatten();
        let mut configuration = Self::from_settings(
            &environment_value,
            file.as_ref(),
            configuration_file.as_ref().map(|file| file.path.as_path()),
            frontend_proxy_url,
        )?;
        if file.is_some() {
            configuration.configuration_path = configuration_file.map(|file| file.path);
        }
        Ok(configuration)
    }
    /// Parse settings from a supplied lookup closure, using local defaults when absent.
    #[cfg(test)]
    pub(crate) fn from_values(
        environment_value: impl Fn(&str) -> Option<String>,
    ) -> Result<Self, ConfigurationError> {
        Self::from_sources(environment_value, None)
    }

    /// Resolve individual typed file fields below environment values, then validate the result.
    fn from_settings(
        environment_value: &impl Fn(&str) -> Option<String>,
        file: Option<&file::FileConfiguration>,
        configuration_path: Option<&std::path::Path>,
        frontend_proxy_url: Option<&str>,
    ) -> Result<Self, ConfigurationError> {
        let defaults = file::FileConfiguration::default();
        let file = file.unwrap_or(&defaults);
        // Blank storage paths are treated as unset, matching blank file values.
        let path_value = |setting_name| {
            environment_value(setting_name)
                .filter(|value| !value.trim().is_empty())
                .map(PathBuf::from)
        };
        let data_directory = path_value("SANDPOST_DATA_DIRECTORY")
            .or_else(|| configuration_path.and_then(|path| file.data_directory(path)))
            .unwrap_or_else(default_data_directory);
        let database_path = data_directory.join(
            path_value("SANDPOST_DATABASE_PATH")
                .or_else(|| file.storage.database_path.clone())
                .unwrap_or_else(|| "sandpost.sqlite3".into()),
        );
        let maximum_scope_depth = environment_value("SANDPOST_MAX_SCOPE_DEPTH")
            .map(|value| {
                value
                    .parse::<usize>()
                    .map_err(|error| ConfigurationError::Invalid {
                        setting_name: "SANDPOST_MAX_SCOPE_DEPTH",
                        reason: error.to_string(),
                    })
            })
            .transpose()?
            .or(file.sandpost.max_scope_depth)
            .or(Some(2));
        for setting_name in ["SANDPOST_SMTP_ENDPOINT", "SANDPOST_SMTP_ENDPOINTS"] {
            if environment_value(setting_name).is_some() {
                return Err(ConfigurationError::Invalid {
                    setting_name,
                    reason: "SMTP endpoints were removed: all mail reaches one pool through the global SMTP server; remove this setting".into(),
                });
            }
        }
        let mail_authentication = environment_choice(
            environment_value,
            "SANDPOST_SMTP_AUTH",
            &[
                ("auto", MailAuthenticationSetting::Automatic),
                ("required", MailAuthenticationSetting::Required),
                ("optional", MailAuthenticationSetting::Optional),
            ],
            file.smtp
                .auth
                .unwrap_or(MailAuthenticationSetting::Automatic),
        )?;
        let mail_encryption = environment_choice(
            environment_value,
            "SANDPOST_SMTP_TLS",
            &[
                ("auto", MailEncryptionSetting::Automatic),
                ("required", MailEncryptionSetting::Required),
                ("off", MailEncryptionSetting::Disabled),
            ],
            file.smtp.tls.unwrap_or(MailEncryptionSetting::Automatic),
        )?;
        let mail_encryption_mode = environment_choice(
            environment_value,
            "SANDPOST_SMTP_TLS_MODE",
            &[
                ("starttls", MailEncryptionMode::StartTls),
                ("implicit", MailEncryptionMode::Implicit),
            ],
            file.smtp.tls_mode.unwrap_or(MailEncryptionMode::StartTls),
        )?;
        let mail_certificate = certificate_paths(
            environment_value,
            "smtp",
            [
                "SANDPOST_SMTP_TLS_CERTIFICATE",
                "SANDPOST_SMTP_TLS_PRIVATE_KEY",
            ],
            [&file.smtp.tls_certificate, &file.smtp.tls_private_key],
        )?;
        let imap = imap_configuration(environment_value, &file.imap, mail_certificate.as_ref())?;
        let mcp_enabled = environment_setting(
            environment_value,
            "SANDPOST_MCP_ENABLED",
            file.mcp.enabled.unwrap_or(true),
            "true or false",
        )?;
        let link_check_allow_internal_addresses = environment_setting(
            environment_value,
            "SANDPOST_LINK_CHECK_ALLOW_INTERNAL_ADDRESSES",
            file.link_check.allow_internal_addresses.unwrap_or(false),
            "true or false",
        )?;
        let defaults = PersonaConfiguration::default();
        let personas = PersonaConfiguration {
            allow_internal_addresses: environment_setting(
                environment_value,
                "SANDPOST_PERSONAS_ALLOW_INTERNAL_ADDRESSES",
                file.personas
                    .allow_internal_addresses
                    .unwrap_or(defaults.allow_internal_addresses),
                "true or false",
            )?,
            maximum_wait_seconds: environment_setting(
                environment_value,
                "SANDPOST_PERSONAS_MAXIMUM_WAIT_SECONDS",
                file.personas
                    .maximum_wait_seconds
                    .unwrap_or(defaults.maximum_wait_seconds),
                "a whole number of seconds",
            )?,
            execution_timeout_seconds: environment_setting(
                environment_value,
                "SANDPOST_PERSONAS_EXECUTION_TIMEOUT_SECONDS",
                file.personas
                    .execution_timeout_seconds
                    .unwrap_or(defaults.execution_timeout_seconds),
                "a whole number of seconds",
            )?,
            concurrent_executions: environment_setting(
                environment_value,
                "SANDPOST_PERSONAS_CONCURRENT_EXECUTIONS",
                file.personas
                    .concurrent_executions
                    .unwrap_or(defaults.concurrent_executions),
                "a whole number",
            )?,
            concurrent_requests: environment_setting(
                environment_value,
                "SANDPOST_PERSONAS_CONCURRENT_REQUESTS",
                file.personas
                    .concurrent_requests
                    .unwrap_or(defaults.concurrent_requests),
                "a whole number",
            )?,
        };
        let outbound = OutboundConfiguration {
            allow_internal_addresses: environment_setting(
                environment_value,
                "SANDPOST_OUTBOUND_ALLOW_INTERNAL_ADDRESSES",
                file.outbound.allow_internal_addresses.unwrap_or(false),
                "true or false",
            )?,
            concurrent_deliveries: environment_setting(
                environment_value,
                "SANDPOST_OUTBOUND_CONCURRENT_DELIVERIES",
                file.outbound.concurrent_deliveries.unwrap_or(4),
                "a whole number",
            )?,
            maximum_attempts: environment_setting(
                environment_value,
                "SANDPOST_OUTBOUND_MAXIMUM_ATTEMPTS",
                file.outbound.maximum_attempts.unwrap_or(8),
                "a whole number",
            )?,
            retry_delay_seconds: environment_setting(
                environment_value,
                "SANDPOST_OUTBOUND_RETRY_DELAY_SECONDS",
                file.outbound.retry_delay_seconds.unwrap_or(60),
                "a whole number of seconds",
            )?,
            // Relative paths resolve against the data directory, like the database path.
            secret_key_path: data_directory.join(
                path_value("SANDPOST_OUTBOUND_SECRET_KEY_FILE")
                    .or_else(|| file.outbound.secret_key_file.clone())
                    .unwrap_or_else(|| "outbound-secret.key".into()),
            ),
        };
        let spam_check_path = |setting_name, configured: &Option<PathBuf>| {
            path_value(setting_name)
                .or_else(|| {
                    configured
                        .clone()
                        .filter(|path| !path.as_os_str().is_empty())
                })
                .map(|path| data_directory.join(path))
        };
        let spam_catalog = spam_check_path("SANDPOST_SPAM_CHECK_CATALOG", &file.spam_check.catalog);
        let spam_catalog_updates = environment_setting(
            environment_value,
            "SANDPOST_SPAM_CHECK_CATALOG_UPDATES",
            file.spam_check.catalog_updates.unwrap_or(true),
            "true or false",
        )?;
        let spam_rules_directory = spam_check_path(
            "SANDPOST_SPAM_CHECK_RULES_DIRECTORY",
            &file.spam_check.rules_directory,
        );
        let web_listen_address = listener_address(
            environment_value,
            "SANDPOST_HTTP_BIND_ADDRESS",
            "SANDPOST_HTTP_PORT",
            file.http.bind_address,
            file.http.port,
            8025,
        )?;
        let public_origin = environment_value("SANDPOST_HTTP_PUBLIC_URL")
            .or_else(|| file.http.public_url.clone())
            .map(|url| url.trim().to_owned())
            .filter(|url| !url.is_empty())
            .map(|url| {
                sandpost_web_api::PublicOrigin::parse(&url).map_err(|_| {
                    ConfigurationError::Invalid {
                        setting_name: "SANDPOST_HTTP_PUBLIC_URL",
                        reason: "expected an http:// or https:// address without a path, such as https://mail.example.com".into(),
                    }
                })
            })
            .transpose()?;
        let mail_listen_address = listener_address(
            environment_value,
            "SANDPOST_SMTP_BIND_ADDRESS",
            "SANDPOST_SMTP_PORT",
            file.smtp.bind_address,
            file.smtp.port,
            1025,
        )?;
        let logging = LoggingConfiguration::default();
        let logging = LoggingConfiguration {
            file_level: environment_value("SANDPOST_LOG_FILE_LEVEL")
                .or_else(|| file.logging.file_level.clone())
                .unwrap_or(logging.file_level),
            retention_days: environment_setting(
                environment_value,
                "SANDPOST_LOG_RETENTION_DAYS",
                file.logging
                    .retention_days
                    .unwrap_or(logging.retention_days),
                "a number of days",
            )?,
            maximum_megabytes: environment_setting(
                environment_value,
                "SANDPOST_LOG_MAXIMUM_MEGABYTES",
                file.logging
                    .maximum_megabytes
                    .unwrap_or(logging.maximum_megabytes),
                "a number of megabytes",
            )?,
        };
        let configuration = Self {
            imap,
            web_listen_address,
            public_origin,
            frontend_proxy_url: frontend_proxy_url
                .map(str::to_owned)
                .or_else(|| file.frontend.proxy_url.clone()),
            frontend_directory: None,
            message_sharing_enabled: true,
            mail_listen_address,
            mail_authentication,
            mail_encryption,
            mail_encryption_mode,
            mail_certificate,
            data_directory,
            database_path,
            maximum_scope_depth,
            mcp_enabled,
            link_check_allow_internal_addresses,
            spam_catalog,
            spam_catalog_updates,
            spam_rules_directory,
            personas,
            outbound,
            log_level: environment_value("SANDPOST_LOG_LEVEL")
                .or_else(|| file.sandpost.log_level.clone())
                .unwrap_or_else(|| "info".into()),
            logging,
            configuration_path: None,
        };
        configuration.validate()?;
        Ok(configuration)
    }
}

/// Refuse removed combined listener settings even when a replacement setting is also present.
fn reject_legacy_listeners(
    environment_value: &impl Fn(&str) -> Option<String>,
) -> Result<(), ConfigurationError> {
    for (setting_name, replacement) in [
        (
            "SANDPOST_HTTP_LISTEN",
            "SANDPOST_HTTP_BIND_ADDRESS and SANDPOST_HTTP_PORT",
        ),
        (
            "SANDPOST_SMTP_LISTEN",
            "SANDPOST_SMTP_BIND_ADDRESS and SANDPOST_SMTP_PORT",
        ),
        (
            "SANDPOST_IMAP_LISTEN",
            "SANDPOST_IMAP_BIND_ADDRESS and SANDPOST_IMAP_PORT; use SANDPOST_IMAP_ENABLED=false to disable IMAP",
        ),
    ] {
        if environment_value(setting_name).is_some() {
            return Err(ConfigurationError::Invalid {
                setting_name,
                reason: format!(
                    "{setting_name} is no longer supported. Use {replacement} instead."
                ),
            });
        }
    }
    Ok(())
}

/// Parse one environment field independently, retaining the resolved file/default value if absent.
fn environment_setting<Value: std::str::FromStr>(
    environment_value: &impl Fn(&str) -> Option<String>,
    setting_name: &'static str,
    fallback: Value,
    expected: &str,
) -> Result<Value, ConfigurationError> {
    match environment_value(setting_name) {
        Some(value) => value.parse().map_err(|_| ConfigurationError::Invalid {
            setting_name,
            reason: format!("expected {expected}, got {value:?}"),
        }),
        None => Ok(fallback),
    }
}

/// Parse a trimmed, case-insensitive enumerated environment setting, else keep the fallback.
fn environment_choice<Value: Copy>(
    environment_value: &impl Fn(&str) -> Option<String>,
    setting_name: &'static str,
    choices: &[(&str, Value)],
    fallback: Value,
) -> Result<Value, ConfigurationError> {
    let Some(value) = environment_value(setting_name) else {
        return Ok(fallback);
    };
    let value = value.trim().to_ascii_lowercase();
    if let Some((_, choice)) = choices.iter().find(|(name, _)| *name == value) {
        return Ok(*choice);
    }
    let names: Vec<&str> = choices.iter().map(|(name, _)| *name).collect();
    let expected = match names.as_slice() {
        [first, second] => format!("{first} or {second}"),
        [leading @ .., last] => format!("{}, or {last}", leading.join(", ")),
        [] => String::new(),
    };
    Err(ConfigurationError::Invalid {
        setting_name,
        reason: format!("expected {expected}, got {value:?}"),
    })
}

/// Resolve a certificate chain/private key pair whose environment fields override file fields
/// independently; `None` when neither is set, and an error when only one is.
fn certificate_paths(
    environment_value: &impl Fn(&str) -> Option<String>,
    file_section: &str,
    [certificate_setting, private_key_setting]: [&'static str; 2],
    [file_certificate, file_private_key]: [&Option<PathBuf>; 2],
) -> Result<Option<MailCertificatePaths>, ConfigurationError> {
    match (
        environment_value(certificate_setting)
            .map(PathBuf::from)
            .or_else(|| file_certificate.clone()),
        environment_value(private_key_setting)
            .map(PathBuf::from)
            .or_else(|| file_private_key.clone()),
    ) {
        (Some(certificate_chain), Some(private_key)) => Ok(Some(MailCertificatePaths {
            certificate_chain,
            private_key,
        })),
        (None, None) => Ok(None),
        (Some(_), None) | (None, Some(_)) => Err(ConfigurationError::Invalid {
            setting_name: certificate_setting,
            reason: format!(
                "set {file_section}.tls_certificate and {file_section}.tls_private_key together (or their {certificate_setting} and {private_key_setting} overrides)"
            ),
        }),
    }
}

/// Compose an IPv4/IPv6 socket only after resolving the address and port independently.
fn listener_address(
    environment_value: &impl Fn(&str) -> Option<String>,
    address_setting: &'static str,
    port_setting: &'static str,
    file_address: Option<IpAddr>,
    file_port: Option<u16>,
    default_port: u16,
) -> Result<SocketAddr, ConfigurationError> {
    let address = environment_setting(
        environment_value,
        address_setting,
        file_address.unwrap_or(IpAddr::V4(Ipv4Addr::LOCALHOST)),
        "an IPv4 or IPv6 address",
    )?;
    let port = environment_setting(
        environment_value,
        port_setting,
        file_port.unwrap_or(default_port),
        "a TCP port from 0 to 65535 (0 requests an ephemeral port)",
    )?;
    Ok(SocketAddr::new(address, port))
}

/// The configuration file to read, and whether its absence stops startup.
#[derive(Debug, Clone, PartialEq, Eq)]
struct ConfigurationFile {
    path: PathBuf,
    /// An explicit `SANDPOST_CONFIG` path must exist; the shared home file may be absent.
    required: bool,
}

impl ConfigurationFile {
    /// An explicit file named by `SANDPOST_CONFIG`; a missing file stops startup.
    fn explicit(path: PathBuf) -> Self {
        Self {
            path,
            required: true,
        }
    }

    /// The shared home file, read only when it exists.
    fn shared(path: PathBuf) -> Self {
        Self {
            path,
            required: false,
        }
    }
}

/// Resolve the configuration file from `SANDPOST_CONFIG`, defaulting to the shared home file.
fn configuration_file(
    environment_value: &impl Fn(&str) -> Option<String>,
) -> Result<Option<ConfigurationFile>, ConfigurationError> {
    let Some(setting_value) = environment_value(CONFIGURATION_PATH_SETTING) else {
        return Ok(dirs::home_dir().map(|home_directory| {
            ConfigurationFile::shared(home_directory.join(SHARED_CONFIGURATION_FILE))
        }));
    };
    let path = PathBuf::from(setting_value.trim());
    if path.as_os_str().is_empty() {
        return Err(ConfigurationError::Invalid {
            setting_name: CONFIGURATION_PATH_SETTING,
            reason: "expected a file path".into(),
        });
    }
    Ok(Some(ConfigurationFile::explicit(path)))
}

/// Use native Application Support/RoamingAppData or XDG data storage, with a relative fallback.
fn default_data_directory() -> PathBuf {
    let application_directory = if cfg!(any(target_os = "macos", target_os = "windows")) {
        "Sandpost"
    } else {
        "sandpost"
    };
    dirs::data_dir()
        .map(|directory| directory.join(application_directory))
        .unwrap_or_else(|| PathBuf::from("data"))
}

impl Configuration {
    /**
     * Return the directory of the log files.
     */
    pub fn log_directory(&self) -> PathBuf {
        self.data_directory.join("logs")
    }

    /**
     * Describe the logs of a process that runs Sandpost.
     */
    pub fn logging_settings(&self, console_colors: bool) -> LoggingSettings {
        let files = (self.logging.file_level.trim() != "off").then(|| LogFileSettings {
            directory: self.log_directory(),
            filter: sandpost_logging::file_filter(&self.logging.file_level),
            retention: RetentionPolicy {
                days: self.logging.retention_days,
                maximum_bytes: self.logging.maximum_megabytes * 1024 * 1024,
            },
            version: env!("CARGO_PKG_VERSION").into(),
        });
        LoggingSettings {
            console_filter: self.log_level.clone(),
            console_colors,
            files,
        }
    }

    /**
     * Place spam engines in the data directory and the user's rules in the home unless set otherwise.
     */
    pub(crate) fn spam_check_settings(&self) -> SpamCheckSettings {
        SpamCheckSettings {
            rules_root: self
                .spam_rules_directory
                .clone()
                .or_else(|| dirs::home_dir().map(|home| home.join(".sandpost"))),
            catalog: self.spam_catalog.clone(),
            catalog_updates: self.spam_catalog_updates,
            ..SpamCheckSettings::new(
                self.data_directory.join("spam-engines"),
                self.data_directory.join("spam-engine-state"),
            )
        }
    }
}

/// Default maximum of concurrent IMAP sessions.
const DEFAULT_IMAP_CONNECTIONS: usize = 64;

/// Resolve IMAP TOML and `SANDPOST_IMAP_*` settings, refusing clear-text password logins on network
/// addresses unless explicitly allowed.
fn imap_configuration(
    environment_value: &impl Fn(&str) -> Option<String>,
    file: &file::ImapConfiguration,
    mail_certificate: Option<&MailCertificatePaths>,
) -> Result<ImapConfiguration, ConfigurationError> {
    let enabled = environment_setting(
        environment_value,
        "SANDPOST_IMAP_ENABLED",
        file.enabled.unwrap_or(true),
        "true or false",
    )?;
    // Validate components even while disabled, but never bind a socket or change persisted state.
    let address = listener_address(
        environment_value,
        "SANDPOST_IMAP_BIND_ADDRESS",
        "SANDPOST_IMAP_PORT",
        file.bind_address,
        file.port,
        1143,
    )?;
    let listen_address = enabled.then_some(address);
    let encryption = environment_choice(
        environment_value,
        "SANDPOST_IMAP_TLS",
        &[
            ("auto", ImapEncryptionSetting::Automatic),
            ("required", ImapEncryptionSetting::Required),
            ("off", ImapEncryptionSetting::Disabled),
        ],
        file.tls.unwrap_or(ImapEncryptionSetting::Automatic),
    )?;
    let encryption_mode = environment_choice(
        environment_value,
        "SANDPOST_IMAP_TLS_MODE",
        &[
            ("implicit", ImapEncryptionMode::Implicit),
            ("starttls", ImapEncryptionMode::StartTls),
        ],
        file.tls_mode.unwrap_or(ImapEncryptionMode::Implicit),
    )?;
    let certificate = certificate_paths(
        environment_value,
        "imap",
        [
            "SANDPOST_IMAP_TLS_CERTIFICATE",
            "SANDPOST_IMAP_TLS_PRIVATE_KEY",
        ],
        [&file.tls_certificate, &file.tls_private_key],
    )?
    .or_else(|| mail_certificate.cloned());
    let maximum_connection_count = match environment_value("SANDPOST_IMAP_MAX_CONNECTIONS") {
        Some(value) => value
            .trim()
            .parse::<usize>()
            .map_err(|_| ConfigurationError::Invalid {
                setting_name: "SANDPOST_IMAP_MAX_CONNECTIONS",
                reason: "expected a number from 1 to 10000".into(),
            })?,
        None => file.max_connections.unwrap_or(DEFAULT_IMAP_CONNECTIONS),
    };
    let advertised_host = environment_value("SANDPOST_IMAP_HOST")
        .or_else(|| file.host.clone())
        .map(|host| host.trim().to_owned())
        .filter(|host| !host.is_empty());
    Ok(ImapConfiguration {
        listen_address,
        encryption,
        encryption_mode,
        certificate,
        advertised_host,
        maximum_connection_count,
    })
}

#[cfg(test)]
mod tests;
