//! Bind the runtime's listeners, either failing startup or waiting until their address is free.
//!
//! A server host stops when an address is taken, so its supervisor and operator notice. The
//! desktop app instead opens without the service, reports it through the application, and takes
//! the address as soon as the other program releases it.
use crate::lifecycle::wait_for_shutdown;
use sandpost_application::{Application, ListenerProblem, ListenerService};
use std::{io, net::SocketAddr, time::Duration};
use tokio::{net::TcpListener, sync::watch};

/// How often a waiting service tries its address again.
const RETRY_INTERVAL: Duration = Duration::from_secs(2);

/// What to do at startup when a listener's address cannot be bound.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum BindFailure {
    /// Fail startup.
    Stop,
    /// Start without the service and keep trying in the background.
    Wait,
}

/// One service's configured address and where its problems are reported.
#[derive(Clone)]
pub(crate) struct ServiceAddress {
    pub application: Application,
    pub service: ListenerService,
    pub address: SocketAddr,
}

impl ServiceAddress {
    /// Judge the attempt made at startup; `None` means that the service has to wait for its address.
    pub(crate) fn accept<Bound>(
        &self,
        attempt: io::Result<Bound>,
        failure: BindFailure,
    ) -> io::Result<Option<Bound>> {
        match attempt {
            Ok(bound) => Ok(Some(bound)),
            Err(error) if failure == BindFailure::Wait => {
                tracing::warn!(%error, "service not started; waiting for its address");
                self.report(&error);
                Ok(None)
            }
            Err(error) => Err(error),
        }
    }

    /// Keep trying until the address is bound, or return `None` at shutdown.
    pub(crate) async fn wait_until_bound<Bound, Attempt>(
        &self,
        shutdown: watch::Receiver<bool>,
        bind: impl Fn() -> Attempt,
    ) -> Option<Bound>
    where
        Attempt: Future<Output = io::Result<Bound>>,
    {
        loop {
            tokio::select! {
                () = wait_for_shutdown(shutdown.clone()) => return None,
                () = tokio::time::sleep(RETRY_INTERVAL) => {}
            }
            match bind().await {
                Ok(bound) => {
                    tracing::info!(address = %self.address, service = ?self.service, "service started after waiting for its address");
                    self.application.clear_listener_problem(self.service);
                    return Some(bound);
                }
                Err(error) => self.report(&error),
            }
        }
    }

    /// Tell the application why the service is not running.
    fn report(&self, error: &io::Error) {
        self.application
            .report_listener_problem(ListenerProblem::new(self.service, self.address, error));
    }
}

/// Bind a TCP address, naming the service in the error, whose kind is preserved.
pub(crate) async fn bind_tcp(name: &str, address: SocketAddr) -> io::Result<TcpListener> {
    TcpListener::bind(address).await.map_err(|error| {
        io::Error::new(error.kind(), format!("{name} listener {address}: {error}"))
    })
}
