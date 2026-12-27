//! Configure tracing and host the shared runtime until a process termination signal.

use sandpost::{Configuration, Logging, RuntimeError, SandpostRuntime, StartupSummary};
use std::io::{IsTerminal, Write};

mod command_line;

/// Run a maintenance command, or start the catcher, report bound listeners, and drain on
/// signals or service failure.
#[tokio::main]
async fn main() -> Result<(), RuntimeError> {
    let arguments: Vec<String> = std::env::args().skip(1).collect();
    let command_line = command_line::parse(&arguments)?;
    #[cfg(debug_assertions)]
    let frontend_proxy_url = match (
        command_line.frontend_proxy_url,
        command_line.frontend_proxy_file,
    ) {
        (Some(url), _) => Some(url),
        (None, Some(path)) => Some(tokio::select! {
            signal = wait_for_termination_signal() => {
                signal?;
                return Ok(());
            }
            result = command_line::read_frontend_proxy_file(path) => result?,
        }),
        (None, None) => None,
    };
    #[cfg(not(debug_assertions))]
    let frontend_proxy_url = command_line.frontend_proxy_url;
    let configuration =
        Configuration::from_environment_with_frontend_proxy_url(frontend_proxy_url.as_deref())?;
    let colors = std::io::stderr().is_terminal() && std::env::var_os("NO_COLOR").is_none();
    let mut settings = configuration.logging_settings(colors);
    if let Some(command) = command_line.maintenance {
        // A command may run beside the server, whose files are its own.
        settings.files = None;
        Logging::install(settings)?;
        return command.run(&configuration).await;
    }
    let logging = Logging::install(settings)?;
    let result = serve(configuration).await;
    if let Err(error) = &result {
        tracing::error!(%error, "Sandpost stopped after a failure");
    }
    logging.finish();
    result
}

/**
 * Run the catcher until a signal or a failure stops it.
 */
async fn serve(configuration: Configuration) -> Result<(), RuntimeError> {
    let mut running = SandpostRuntime::start(configuration.clone()).await?;
    let bootstrap_secret = running
        .application
        .instance()
        .bootstrap_secret_for_startup()?;
    let output_result = {
        let mut output = std::io::stdout().lock();
        write!(
            output,
            "{}",
            StartupSummary {
                configuration: &configuration,
                mail_listen_address: running.mail_listen_address,
                mail_authentication_required: running.mail_authentication_required,
                mail_encryption: running.mail_encryption,
                web_listen_address: running.web_listen_address,
                imap: running.imap.as_ref(),
                bootstrap_secret: bootstrap_secret.as_deref(),
                listener_problems: &running.listener_problems,
            }
        )
        .and_then(|()| output.flush())
    };
    drop(bootstrap_secret);
    if let Err(error) = output_result {
        let _ = running.shutdown().await;
        return Err(error.into());
    }
    let result = tokio::select! {
        signal = wait_for_termination_signal() => signal.map_err(Into::into),
        result = running.wait() => result,
    };
    let shutdown_result = running.shutdown().await;
    result.and(shutdown_result)
}

/// Wait for the platform's standard interrupt or termination signal.
async fn wait_for_termination_signal() -> std::io::Result<()> {
    #[cfg(unix)]
    {
        let mut terminate =
            tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
        tokio::select! { result = tokio::signal::ctrl_c() => result, _ = terminate.recv() => Ok(()) }
    }
    #[cfg(not(unix))]
    tokio::signal::ctrl_c().await
}
