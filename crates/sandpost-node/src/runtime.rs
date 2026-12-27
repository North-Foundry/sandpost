//! Startup, listener supervision, shutdown, and the native runtime's lifetime.

use crate::NativeRuntime;
use crate::boundary::{application_error, instance_error, native_error, serialize};
use napi::{Error, Result, Status};
use napi_derive::napi;
use sandpost::{Configuration, Logging, SandpostRuntime, StartupSummary, sandpost_level};
use serde_json::Value;
use std::{io::Write, path::PathBuf};
use tokio::sync::{Mutex, watch};

#[napi]
impl NativeRuntime {
    /// Start the shared HTTP/SMTP/IMAP runtime using shared environment and file configuration.
    /// A service whose address is taken does not stop the app: it waits, and `listenerProblems`
    /// lists it. Browsers get the built frontend from `frontend_directory`; without it, HTTP serves
    /// only the API.
    #[napi(factory)]
    pub async fn start(frontend_directory: Option<String>) -> Result<Self> {
        let mut configuration = Configuration::from_environment().map_err(native_error)?;
        configuration.frontend_directory = frontend_directory.map(PathBuf::from);
        // The app runs on a personal computer, whose links other people could not open.
        configuration.message_sharing_enabled = false;
        let logging =
            Logging::install(configuration.logging_settings(false)).map_err(native_error)?;
        let result = Self::start_with(configuration, logging.clone()).await;
        if let Err(error) = &result {
            tracing::error!(%error, "the runtime could not start");
            logging.finish();
        }
        result
    }

    /// Report the global SMTP server's actual bind address at startup, including a
    /// system-allocated port, or its configured address while it waits for it.
    #[napi(getter)]
    pub fn smtp_address(&self) -> String {
        self.smtp_address.clone()
    }

    /// Report the shared HTTP listener available to external development tools.
    #[napi(getter)]
    pub fn http_address(&self) -> String {
        self.http_address.clone()
    }

    /// Report where log files are, so that the app writes its own beside them; none when they are off.
    #[napi(getter)]
    pub fn log_directory(&self) -> Option<String> {
        self.log_directory.clone()
    }

    /// Report the most detailed level to write, in capitals, so that the app's log follows the same
    /// setting; none when nothing is.
    #[napi(getter)]
    pub fn log_level(&self) -> Option<String> {
        self.log_level.clone()
    }

    /// List the services that are not running because their address is taken, as far as the
    /// session user may know.
    #[napi]
    pub async fn listener_problems(&self) -> Result<Value> {
        let user = self.ensure_authenticated().await?;
        serialize(
            self.application
                .authorized(&user)
                .listener_problems()
                .await
                .map_err(application_error)?,
        )
    }

    /// Observe listener termination and propagate runtime failures to the desktop host.
    #[napi]
    pub async fn wait(&self) -> Result<()> {
        let mut completion = self.completion.clone();
        loop {
            if let Some(result) = completion.borrow().clone() {
                return result.map_err(native_error);
            }
            completion.changed().await.map_err(native_error)?;
        }
    }

    /// Request shutdown once and await the shared bounded listener drain; safe to repeat.
    #[napi]
    pub async fn shutdown(&self) -> Result<()> {
        self.stop.send_replace(true);
        self.cancel_events();
        self.wait().await
    }
}

impl NativeRuntime {
    /**
     * Start the listeners and keep them running until a stop is requested.
     */
    async fn start_with(configuration: Configuration, logging: Logging) -> Result<Self> {
        let log_files = configuration.logging_settings(false).files;
        let log_directory = log_files
            .as_ref()
            .map(|files| files.directory.to_string_lossy().into_owned());
        let log_level = log_files
            .and_then(|files| sandpost_level(&files.filter))
            .map(|level| format!("{level:?}").to_uppercase());
        let mut running = SandpostRuntime::start_with_available_listeners(configuration.clone())
            .await
            .map_err(native_error)?;
        let application = running.application.clone();
        let bootstrap_secret = application
            .instance()
            .bootstrap_secret_for_startup()
            .map_err(instance_error)?;
        let startup = StartupSummary {
            configuration: &configuration,
            mail_listen_address: running.mail_listen_address,
            mail_authentication_required: running.mail_authentication_required,
            mail_encryption: running.mail_encryption,
            web_listen_address: running.web_listen_address,
            imap: running.imap.as_ref(),
            bootstrap_secret: bootstrap_secret.as_deref(),
            listener_problems: &running.listener_problems,
        };
        let mut stdout = std::io::stdout().lock();
        write!(stdout, "{startup}")
            .and_then(|()| stdout.flush())
            .map_err(native_error)?;
        let events = Mutex::new(application.subscribe());
        let changes = Mutex::new(application.subscribe_changes());
        let (session_token, _) = watch::channel(None);
        let smtp_address = running.mail_listen_address.to_string();
        let http_address = running.web_listen_address.to_string();
        let (stop, mut stop_receiver) = watch::channel(false);
        let (cancel_events, _) = watch::channel(false);
        let (completed, completion) = watch::channel(None);
        tokio::spawn(async move {
            let result = tokio::select! {
                _ = stop_receiver.changed() => Ok(()),
                result = running.wait() => result,
            };
            let result = result
                .and(running.shutdown().await)
                .map_err(|error| error.to_string());
            logging.finish();
            let _ = completed.send(Some(result));
        });
        Ok(Self {
            application,
            session_token,
            events,
            changes,
            stop,
            cancel_events,
            completion,
            smtp_address,
            http_address,
            log_directory,
            log_level,
        })
    }

    /// Reject operations after shutdown or unexpected runtime termination.
    pub(super) fn ensure_running(&self) -> Result<()> {
        if *self.stop.borrow() || self.completion.borrow().is_some() {
            return Err(Error::new(
                Status::GenericFailure,
                "Sandpost runtime has stopped",
            ));
        }
        Ok(())
    }
}

impl Drop for NativeRuntime {
    /// A dropped native handle still requests bounded listener draining.
    fn drop(&mut self) {
        self.stop.send_replace(true);
        self.cancel_events.send_replace(true);
    }
}
