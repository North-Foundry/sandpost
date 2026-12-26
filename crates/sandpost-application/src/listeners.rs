//! Read-only status of the single configuration-owned SMTP listener, and the services whose address
//! the host is still waiting for.
//!
//! The hosting runtime implements [`MailListenerControl`] to expose its configured and bound
//! addresses. Applications without a runtime report no listener state.
use crate::{Application, ApplicationChange, ApplicationError, AuthorizedApplication};
use async_trait::async_trait;
use sandpost_core::GlobalRole;
use serde::Serialize;
use std::{io, net::SocketAddr};

/// Where the address the listener uses came from.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MailListenerSource {
    /// The resolved process configuration, including environment, TOML, and defaults.
    Configuration,
}

/// Lifecycle state of the global SMTP listener.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MailListenerState {
    /// The listener is bound and accepting SMTP sessions.
    Listening,
    /// No address is configured, so the instance receives no SMTP traffic.
    Disabled,
    /// Binding or accepting failed; `error` explains why (for example, a port already in use).
    Failed,
}

/// How the global SMTP listener protects sessions in transit.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum MailListenerEncryption {
    /// No TLS; everything, including SMTP AUTH credentials, travels in clear text.
    None,
    /// STARTTLS is offered, but clients may also continue in clear text.
    StartTlsOptional,
    /// Clients must upgrade with STARTTLS before AUTH or mail.
    StartTlsRequired,
    /// Every connection starts with a TLS handshake.
    Implicit,
}

/// Observable status of the global SMTP listener.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MailListenerStatus {
    /// The address the runtime tries to bind, after resolving environment, TOML, and defaults.
    pub configured_address: Option<SocketAddr>,
    /// The actual bound address, including a system-allocated port.
    pub bound_address: Option<SocketAddr>,
    pub source: MailListenerSource,
    pub state: MailListenerState,
    pub error: Option<String>,
    /// Whether sessions must authenticate with an SMTP access before submitting mail.
    ///
    /// The runtime decides this for the configured address: by default loopback listeners accept
    /// unauthenticated local mail, while any other address requires authentication.
    pub authentication_required: bool,
    /// How sessions on the configured address are protected in transit.
    pub encryption: MailListenerEncryption,
}

impl MailListenerStatus {
    /// Describe a runtime whose SMTP listener is stopped.
    pub fn disabled() -> Self {
        Self {
            configured_address: None,
            bound_address: None,
            source: MailListenerSource::Configuration,
            state: MailListenerState::Disabled,
            error: None,
            authentication_required: false,
            encryption: MailListenerEncryption::None,
        }
    }
}

/// Report the configuration-owned SMTP listener without allowing management edits.
#[async_trait]
pub trait MailListenerControl: Send + Sync {
    /// Report the current status of the listener.
    async fn status(&self) -> MailListenerStatus;
}

/// A network service the runtime offers.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ListenerService {
    Smtp,
    Imap,
    Http,
}

/// Why a service could not take its address, as far as an interface can explain it.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum ListenerProblemReason {
    /// Another program already listens on the address.
    AddressInUse,
    /// The operating system does not let this process use the address.
    PermissionDenied,
    /// Anything else; the error text is the only explanation.
    Other,
}

/// A service that is not running because its configured address could not be bound.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ListenerProblem {
    pub service: ListenerService,
    pub address: SocketAddr,
    pub reason: ListenerProblemReason,
    pub error: String,
}

impl ListenerProblem {
    /// Describe a failed bind of a service's configured address.
    pub fn new(service: ListenerService, address: SocketAddr, error: &io::Error) -> Self {
        Self {
            service,
            address,
            reason: match error.kind() {
                io::ErrorKind::AddrInUse => ListenerProblemReason::AddressInUse,
                io::ErrorKind::PermissionDenied => ListenerProblemReason::PermissionDenied,
                _ => ListenerProblemReason::Other,
            },
            error: error.to_string(),
        }
    }
}

impl Application {
    /// Record why a service is not running, announcing it only when something changed.
    pub fn report_listener_problem(&self, problem: ListenerProblem) {
        let changed = self.listener_problems.write().is_ok_and(|mut problems| {
            problems.insert(problem.service, problem.clone()).as_ref() != Some(&problem)
        });
        if changed {
            self.notify_change(ApplicationChange::Listeners);
        }
    }

    /// Forget a service's problem once it runs, and announce it.
    pub fn clear_listener_problem(&self, service: ListenerService) {
        let changed = self
            .listener_problems
            .write()
            .is_ok_and(|mut problems| problems.remove(&service).is_some());
        if changed {
            self.notify_change(ApplicationChange::Listeners);
        }
    }

    /// List the services that are not running, in a stable order.
    pub fn listener_problems(&self) -> Vec<ListenerProblem> {
        self.listener_problems
            .read()
            .map(|problems| problems.values().cloned().collect())
            .unwrap_or_default()
    }
}

impl AuthorizedApplication {
    /// List the services that are not running: all of them for an Owner, and only IMAP, which
    /// everyone connects to, for other users.
    pub async fn listener_problems(&self) -> Result<Vec<ListenerProblem>, ApplicationError> {
        let owner = self.account().await?.global_role == GlobalRole::Owner;
        let mut problems = self.application.listener_problems();
        problems.retain(|problem| owner || problem.service == ListenerService::Imap);
        Ok(problems)
    }
}
